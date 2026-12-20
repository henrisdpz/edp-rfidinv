-- Run once, under postgres.migrate's transaction and application write lock.
-- Keep both namespaces locked until all dependent records use core keys.
-- The initial SQLite import may have deferred the parent and position checks.
SET CONSTRAINTS ALL IMMEDIATE;
LOCK TABLE core.equipment, core.location, core.vehicle, inventory_app.equipment_position,
    inventory_app.stock_request, inventory_app.stock_event, inventory_app.stock_policy
    IN ACCESS EXCLUSIVE MODE;

ALTER TABLE core.equipment ADD COLUMN parent_equipment_id bigint
    REFERENCES core.equipment(equipment_id) ON DELETE SET NULL DEFERRABLE;
UPDATE core.equipment child SET parent_equipment_id = parent.equipment_id
FROM core.equipment parent WHERE child.inventory_parent_api_id = parent.inventory_api_id;
CREATE INDEX ix_equipment_parent ON core.equipment(parent_equipment_id);

ALTER TABLE inventory_app.equipment_position DROP CONSTRAINT equipment_position_core_asset_fk;
UPDATE inventory_app.equipment_position p SET equipment_id = e.equipment_id
FROM core.equipment e WHERE e.inventory_api_id = p.equipment_id;
ALTER TABLE inventory_app.equipment_position ADD CONSTRAINT equipment_position_core_asset_fk
    FOREIGN KEY (equipment_id) REFERENCES core.equipment(equipment_id) ON DELETE CASCADE;

-- Stock history includes archived records. Never match by asset tag or plate.
-- A missing lookup must fail, even if the old number matches another core row.
CREATE FUNCTION pg_temp.core_place(old_key text) RETURNS text LANGUAGE plpgsql STRICT AS $$
DECLARE result text;
BEGIN
    IF old_key !~ '^[0-9]+:site:[0-9]+$' THEN RETURN old_key; END IF;
    SELECT split_part(old_key, ':', 1) || ':site:' || location_id INTO STRICT result
    FROM core.location WHERE inventory_api_id = split_part(old_key, ':', 3)::bigint;
    RETURN result;
END $$;

DO $$
BEGIN
    IF EXISTS (SELECT FROM inventory_app.stock_event s WHERE s.vehicle IS NOT NULL AND
               NOT EXISTS (SELECT FROM core.vehicle v WHERE v.inventory_api_id = s.vehicle)) THEN
        RAISE EXCEPTION 'Veículo sem correspondência no histórico de estoque.';
    END IF;
END $$;

-- Rebuild the unique indexes after mapping so swaps and shifts cannot collide.
DROP INDEX inventory_app.stock_pending_asset;
UPDATE inventory_app.stock_request r
SET asset_id = (SELECT equipment_id FROM core.equipment WHERE inventory_api_id = r.asset_id);
CREATE UNIQUE INDEX stock_pending_asset ON inventory_app.stock_request(asset_id) WHERE state = 'PENDING';

UPDATE inventory_app.stock_event s SET
    asset_id = (SELECT equipment_id FROM core.equipment WHERE inventory_api_id = s.asset_id),
    vehicle = (SELECT vehicle_id FROM core.vehicle WHERE inventory_api_id = s.vehicle),
    place_key = pg_temp.core_place(s.place_key),
    previous_key = pg_temp.core_place(s.previous_key);

ALTER TABLE inventory_app.stock_policy DROP CONSTRAINT stock_policy_pkey;
UPDATE inventory_app.stock_policy SET place_key = pg_temp.core_place(place_key);
ALTER TABLE inventory_app.stock_policy ADD PRIMARY KEY (place_key, category_key);
DROP FUNCTION pg_temp.core_place(text);

CREATE OR REPLACE VIEW inventory_app.asset_catalog AS
SELECT location.location_id AS id, location.inventory_kind AS kind, location.name,
       parent.location_id AS parent_id, ''::text AS plate, location.latitude, location.longitude
FROM core.location AS location
LEFT JOIN core.location AS parent ON parent.location_id = location.parent_location_id
WHERE location.deleted_at IS NULL AND location.inventory_kind <> 'unassigned'
UNION ALL
SELECT vehicle.vehicle_id, 'vehicle', coalesce(vehicle.inventory_name, concat_ws(' ', vehicle.brand, vehicle.model)),
       location.location_id, vehicle.plate::text, NULL::core.latitude, NULL::core.longitude
FROM core.vehicle AS vehicle
JOIN core.location AS location ON location.location_id = vehicle.base_location_id
WHERE vehicle.deleted_at IS NULL;

CREATE OR REPLACE VIEW inventory_app.equipment AS
SELECT asset.equipment_id AS id, asset.asset_tag, asset.name, asset.inventory_location AS location, asset.status,
       asset.parent_equipment_id AS parent_id,
       CASE WHEN category.code = 'INV-UNCLASSIFIED' THEN '' ELSE category.name END AS category,
       model.manufacturer, CASE WHEN site.inventory_kind <> 'unassigned' THEN site.location_id END AS site_id,
       vehicle.vehicle_id AS vehicle_id
FROM core.equipment AS asset
JOIN core.equipment_model AS model ON model.equipment_model_id = asset.equipment_model_id
JOIN core.equipment_category AS category ON category.equipment_category_id = model.equipment_category_id
JOIN core.location AS site ON site.location_id = asset.home_location_id
LEFT JOIN core.vehicle AS vehicle ON vehicle.vehicle_id = asset.current_vehicle_id
WHERE asset.deleted_at IS NULL;

CREATE OR REPLACE FUNCTION inventory_app.write_core_catalog() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE parent_pk bigint; organization bigint; generated_code text;
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD.kind = 'vehicle' THEN
            IF EXISTS (
                SELECT 1 FROM core.equipment AS asset JOIN core.vehicle AS vehicle
                ON vehicle.vehicle_id = asset.current_vehicle_id WHERE vehicle.vehicle_id = OLD.id
            ) THEN
                RAISE EXCEPTION 'O veículo ainda tem ativos vinculados.' USING ERRCODE = '23503';
            END IF;
            DELETE FROM core.vehicle WHERE vehicle_id = OLD.id;
        ELSE
            DELETE FROM core.location WHERE location_id = OLD.id;
        END IF;
        RETURN OLD;
    END IF;

    SELECT location_id, organization_id INTO parent_pk, organization
    FROM core.location WHERE location_id = NEW.parent_id;
    IF TG_OP = 'INSERT' THEN
        organization := coalesce(organization, (SELECT organization_id FROM inventory_app.core_settings));
        generated_code := 'INV-' || gen_random_uuid()::text;
        IF NEW.kind = 'vehicle' THEN
            INSERT INTO core.vehicle(organization_id, fleet_code, plate, brand, model, base_location_id, inventory_name)
            VALUES (organization, generated_code, NEW.plate, '', NEW.name, parent_pk, NEW.name) RETURNING vehicle_id INTO NEW.id;
        ELSE
            INSERT INTO core.location(organization_id, parent_location_id, code, name, type, address_line, city,
                                      latitude, longitude, inventory_kind)
            VALUES (organization, parent_pk, generated_code, NEW.name,
                    CASE WHEN NEW.kind = 'location' THEN 'OTHER'::core.location_type ELSE 'BRANCH'::core.location_type END,
                    '', '', NEW.latitude, NEW.longitude, NEW.kind) RETURNING location_id INTO NEW.id;
        END IF;
    ELSIF NEW.kind = 'vehicle' THEN
        UPDATE core.vehicle SET inventory_name = NEW.name, plate = NEW.plate, base_location_id = parent_pk
        WHERE vehicle_id = OLD.id AND (organization_id = organization OR organization IS NULL);
        IF NOT FOUND THEN RAISE EXCEPTION 'Organização do veículo incompatível.' USING ERRCODE = '23514'; END IF;
    ELSE
        UPDATE core.location SET name = NEW.name, parent_location_id = parent_pk, latitude = NEW.latitude, longitude = NEW.longitude
        WHERE location_id = OLD.id AND (organization_id = organization OR organization IS NULL);
        IF NOT FOUND THEN RAISE EXCEPTION 'Organização da sede incompatível.' USING ERRCODE = '23514'; END IF;
    END IF;
    RETURN NEW;
END $$;


CREATE OR REPLACE FUNCTION inventory_app.write_core_equipment() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE organization bigint; site_pk bigint; vehicle_pk bigint; category_pk bigint; model_pk bigint;
DECLARE current_category text; current_manufacturer text; inventory_category text;
BEGIN
    IF TG_OP = 'DELETE' THEN
        DELETE FROM core.equipment WHERE equipment_id = OLD.id;
        RETURN OLD;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        SELECT organization_id, equipment_model_id INTO organization, model_pk
        FROM core.equipment WHERE equipment_id = OLD.id;
        current_category := OLD.category;
        current_manufacturer := OLD.manufacturer;
    END IF;
    IF NEW.site_id IS NOT NULL THEN
        SELECT location_id INTO site_pk FROM core.location WHERE location_id = NEW.site_id
          AND (organization_id = organization OR organization IS NULL);
        IF site_pk IS NULL THEN RAISE EXCEPTION 'Sede de outra organização.' USING ERRCODE = '23514'; END IF;
        IF organization IS NULL THEN
            SELECT organization_id INTO organization FROM core.location WHERE location_id = site_pk;
        END IF;
    END IF;
    organization := coalesce(organization, (SELECT organization_id FROM inventory_app.core_settings));
    IF site_pk IS NULL THEN
        SELECT location_id INTO site_pk FROM core.location
        WHERE organization_id = organization AND inventory_kind = 'unassigned' ORDER BY location_id LIMIT 1;
        IF site_pk IS NULL THEN
            INSERT INTO core.location(organization_id, code, name, type, address_line, city, inventory_kind)
            VALUES (organization, 'INV-UNASSIGNED', 'Sem sede', 'OTHER', '', '', 'unassigned')
            RETURNING location_id INTO site_pk;
        END IF;
    END IF;
    SELECT vehicle_id INTO vehicle_pk FROM core.vehicle
    WHERE vehicle_id = NEW.vehicle_id AND organization_id = organization;
    IF NEW.vehicle_id IS NOT NULL AND vehicle_pk IS NULL THEN
        RAISE EXCEPTION 'Veículo de outra organização.' USING ERRCODE = '23514';
    END IF;

    IF model_pk IS NULL OR current_category IS DISTINCT FROM NEW.category OR current_manufacturer IS DISTINCT FROM NEW.manufacturer THEN
        inventory_category := coalesce(nullif(NEW.category, ''), 'Sem categoria');
        SELECT equipment_category_id INTO category_pk FROM core.equipment_category
        WHERE organization_id = organization AND deleted_at IS NULL AND
           ((NEW.category <> '' AND name = inventory_category AND code <> 'INV-UNCLASSIFIED') OR
            (NEW.category = '' AND code = 'INV-UNCLASSIFIED'))
        ORDER BY equipment_category_id LIMIT 1;
        IF category_pk IS NULL THEN
            INSERT INTO core.equipment_category(organization_id, code, name)
            VALUES (organization, CASE WHEN NEW.category = '' THEN 'INV-UNCLASSIFIED'
                ELSE 'INV-' || gen_random_uuid()::text END, inventory_category)
            RETURNING equipment_category_id INTO category_pk;
        END IF;
        SELECT equipment_model_id INTO model_pk FROM core.equipment_model
        WHERE organization_id = organization AND equipment_category_id = category_pk AND manufacturer = NEW.manufacturer
            AND model_name = 'Cadastro de inventário / ' || category_pk AND deleted_at IS NULL
        ORDER BY equipment_model_id LIMIT 1;
        IF model_pk IS NULL THEN
            INSERT INTO core.equipment_model(organization_id, equipment_category_id, manufacturer, model_name)
            VALUES (organization, category_pk, NEW.manufacturer, 'Cadastro de inventário / ' || category_pk)
            RETURNING equipment_model_id INTO model_pk;
        END IF;
    END IF;

    IF TG_OP = 'INSERT' THEN
        INSERT INTO core.equipment(organization_id, equipment_model_id, asset_tag, name, status,
            home_location_id, current_vehicle_id, inventory_location,
            parent_equipment_id)
        VALUES (organization, model_pk, NEW.asset_tag, NEW.name, NEW.status, site_pk, vehicle_pk,
            NEW.location, NEW.parent_id) RETURNING equipment_id INTO NEW.id;
    ELSE
        UPDATE core.equipment SET equipment_model_id = model_pk, asset_tag = NEW.asset_tag, name = NEW.name,
            status = NEW.status, home_location_id = site_pk, current_vehicle_id = vehicle_pk,
            inventory_legacy_assignment = inventory_legacy_assignment AND NEW.status = 'ASSIGNED' AND vehicle_pk IS NULL,
            inventory_location = NEW.location, parent_equipment_id = NEW.parent_id
        WHERE equipment_id = OLD.id;
    END IF;
    RETURN NEW;
END $$;


CREATE OR REPLACE VIEW inventory_app.stock_units AS
SELECT e.equipment_id AS asset_id, e.asset_tag, e.name, e.status::text AS status,
       e.organization_id::text || ':' || CASE
           WHEN l.inventory_kind <> 'unassigned' THEN 'site:' || l.location_id::text
           ELSE 'text:' || lower(trim(coalesce(e.inventory_location, ''))) END AS place_key,
       coalesce(nullif(o.trade_name, ''), o.legal_name) AS organization,
       coalesce(CASE WHEN l.inventory_kind <> 'unassigned' THEN l.name END,
                nullif(trim(e.inventory_location), ''), 'Sem localização') AS place,
       c.equipment_category_id::text AS category_key,
       CASE WHEN c.code = 'INV-UNCLASSIFIED' THEN 'Sem categoria' ELSE c.name END AS category,
       v.vehicle_id AS vehicle
FROM core.equipment e
JOIN core.organization o ON o.organization_id = e.organization_id
JOIN core.equipment_model m ON m.equipment_model_id = e.equipment_model_id
JOIN core.equipment_category c ON c.equipment_category_id = m.equipment_category_id
LEFT JOIN core.vehicle v ON v.vehicle_id = e.current_vehicle_id AND v.deleted_at IS NULL
LEFT JOIN core.location l ON l.location_id = coalesce(v.current_location_id, v.base_location_id,
    e.current_location_id, e.home_location_id) AND l.deleted_at IS NULL
WHERE e.deleted_at IS NULL;


-- RESTRICT is intentional: abort if an unconverted dependency remains.
ALTER TABLE core.equipment DROP COLUMN inventory_parent_api_id, DROP COLUMN inventory_api_id;
ALTER TABLE core.vehicle DROP COLUMN inventory_api_id;
ALTER TABLE core.location DROP COLUMN inventory_api_id;
DROP SEQUENCE inventory_app.catalog_api_id, inventory_app.equipment_api_id;
