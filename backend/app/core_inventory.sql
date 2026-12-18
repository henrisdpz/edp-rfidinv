-- Compatibility views expose stable API IDs while core owns the operational records.
SET LOCAL search_path TO inventory_app, pg_catalog;

CREATE SEQUENCE inventory_app.catalog_api_id;
CREATE SEQUENCE inventory_app.equipment_api_id;

SELECT setval('inventory_app.catalog_api_id', coalesce(max(id), 1), count(*) > 0) FROM asset_catalog;
SELECT setval('inventory_app.equipment_api_id', coalesce(max(id), 1), count(*) > 0) FROM equipment;

ALTER TABLE core.location ADD COLUMN inventory_api_id bigint NOT NULL UNIQUE DEFAULT nextval('inventory_app.catalog_api_id');
ALTER TABLE core.location ADD COLUMN inventory_kind text NOT NULL DEFAULT 'site'
    CHECK (inventory_kind IN ('location', 'site', 'unassigned'));
ALTER TABLE core.vehicle ADD COLUMN inventory_api_id bigint NOT NULL UNIQUE DEFAULT nextval('inventory_app.catalog_api_id');
ALTER TABLE core.vehicle ADD COLUMN inventory_name text;
ALTER TABLE core.equipment ADD COLUMN inventory_api_id bigint NOT NULL UNIQUE DEFAULT nextval('inventory_app.equipment_api_id');
ALTER TABLE core.equipment ADD COLUMN inventory_location text NOT NULL DEFAULT '';
ALTER TABLE core.equipment ADD COLUMN inventory_legacy_assignment boolean NOT NULL DEFAULT false;
ALTER TABLE core.equipment ADD COLUMN inventory_parent_api_id bigint REFERENCES core.equipment(inventory_api_id)
    ON DELETE SET NULL DEFERRABLE;
ALTER TABLE core.equipment DROP CONSTRAINT ck_equipment_assigned_needs_vehicle;
ALTER TABLE core.equipment ADD CONSTRAINT ck_equipment_assigned_needs_vehicle CHECK (
    status <> 'ASSIGNED' OR current_vehicle_id IS NOT NULL OR inventory_legacy_assignment
);
CREATE INDEX ON core.equipment(inventory_parent_api_id);

CREATE TABLE inventory_app.core_settings (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    organization_id bigint NOT NULL REFERENCES core.organization(organization_id)
);
DO $$
DECLARE selected bigint;
BEGIN
    SELECT min(organization_id) INTO selected FROM core.organization
    WHERE deleted_at IS NULL HAVING count(*) = 1;
    IF selected IS NULL THEN
        INSERT INTO core.organization(legal_name) VALUES ('Inventário operacional')
        RETURNING organization_id INTO selected;
    END IF;
    INSERT INTO inventory_app.core_settings(organization_id) VALUES (selected);
END $$;

ALTER TABLE inventory_app.asset_catalog RENAME TO legacy_asset_catalog;
ALTER TABLE inventory_app.equipment RENAME TO legacy_equipment;

CREATE VIEW inventory_app.asset_catalog AS
SELECT location.inventory_api_id AS id, location.inventory_kind AS kind, location.name,
       parent.inventory_api_id AS parent_id, ''::text AS plate, location.latitude, location.longitude
FROM core.location AS location
LEFT JOIN core.location AS parent ON parent.location_id = location.parent_location_id
WHERE location.deleted_at IS NULL AND location.inventory_kind <> 'unassigned'
UNION ALL
SELECT vehicle.inventory_api_id, 'vehicle', coalesce(vehicle.inventory_name, concat_ws(' ', vehicle.brand, vehicle.model)),
       location.inventory_api_id, vehicle.plate::text, NULL::core.latitude, NULL::core.longitude
FROM core.vehicle AS vehicle
JOIN core.location AS location ON location.location_id = vehicle.base_location_id
WHERE vehicle.deleted_at IS NULL;

CREATE VIEW inventory_app.equipment AS
SELECT asset.inventory_api_id AS id, asset.asset_tag, asset.name, asset.inventory_location AS location, asset.status,
       asset.inventory_parent_api_id AS parent_id,
       CASE WHEN category.code = 'INV-UNCLASSIFIED' THEN '' ELSE category.name END AS category,
       model.manufacturer, CASE WHEN site.inventory_kind <> 'unassigned' THEN site.inventory_api_id END AS site_id,
       vehicle.inventory_api_id AS vehicle_id
FROM core.equipment AS asset
JOIN core.equipment_model AS model ON model.equipment_model_id = asset.equipment_model_id
JOIN core.equipment_category AS category ON category.equipment_category_id = model.equipment_category_id
JOIN core.location AS site ON site.location_id = asset.home_location_id
LEFT JOIN core.vehicle AS vehicle ON vehicle.vehicle_id = asset.current_vehicle_id
WHERE asset.deleted_at IS NULL;

CREATE FUNCTION inventory_app.write_core_catalog() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE parent_pk bigint; organization bigint; generated_code text;
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD.kind = 'vehicle' THEN
            IF EXISTS (
                SELECT 1 FROM core.equipment AS asset JOIN core.vehicle AS vehicle
                ON vehicle.vehicle_id = asset.current_vehicle_id WHERE vehicle.inventory_api_id = OLD.id
            ) THEN
                RAISE EXCEPTION 'O veículo ainda tem ativos vinculados.' USING ERRCODE = '23503';
            END IF;
            DELETE FROM core.vehicle WHERE inventory_api_id = OLD.id;
        ELSE
            DELETE FROM core.location WHERE inventory_api_id = OLD.id;
        END IF;
        RETURN OLD;
    END IF;

    SELECT location_id, organization_id INTO parent_pk, organization
    FROM core.location WHERE inventory_api_id = NEW.parent_id;
    IF TG_OP = 'INSERT' THEN
        NEW.id := coalesce(NEW.id, nextval('inventory_app.catalog_api_id'));
        organization := coalesce(organization, (SELECT organization_id FROM inventory_app.core_settings));
        generated_code := 'INV-' || NEW.id;
        IF NEW.kind = 'vehicle' THEN
            INSERT INTO core.vehicle(organization_id, fleet_code, plate, brand, model, base_location_id, inventory_api_id, inventory_name)
            VALUES (organization, generated_code, NEW.plate, '', NEW.name, parent_pk, NEW.id, NEW.name);
        ELSE
            INSERT INTO core.location(organization_id, parent_location_id, code, name, type, address_line, city,
                                      latitude, longitude, inventory_api_id, inventory_kind)
            VALUES (organization, parent_pk, generated_code, NEW.name,
                    CASE WHEN NEW.kind = 'location' THEN 'OTHER'::core.location_type ELSE 'BRANCH'::core.location_type END,
                    '', '', NEW.latitude, NEW.longitude, NEW.id, NEW.kind);
        END IF;
    ELSIF NEW.kind = 'vehicle' THEN
        UPDATE core.vehicle SET inventory_name = NEW.name, plate = NEW.plate, base_location_id = parent_pk
        WHERE inventory_api_id = OLD.id AND (organization_id = organization OR organization IS NULL);
        IF NOT FOUND THEN RAISE EXCEPTION 'Organização do veículo incompatível.' USING ERRCODE = '23514'; END IF;
    ELSE
        UPDATE core.location SET name = NEW.name, parent_location_id = parent_pk, latitude = NEW.latitude, longitude = NEW.longitude
        WHERE inventory_api_id = OLD.id AND (organization_id = organization OR organization IS NULL);
        IF NOT FOUND THEN RAISE EXCEPTION 'Organização da sede incompatível.' USING ERRCODE = '23514'; END IF;
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER core_catalog_write INSTEAD OF INSERT OR UPDATE OR DELETE ON inventory_app.asset_catalog
FOR EACH ROW EXECUTE FUNCTION inventory_app.write_core_catalog();

CREATE FUNCTION inventory_app.write_core_equipment() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE organization bigint; site_pk bigint; vehicle_pk bigint; category_pk bigint; model_pk bigint;
DECLARE current_category text; current_manufacturer text; inventory_category text;
DECLARE legacy_assignment boolean;
BEGIN
    IF TG_OP = 'DELETE' THEN
        DELETE FROM core.equipment WHERE inventory_api_id = OLD.id;
        RETURN OLD;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        SELECT organization_id, equipment_model_id INTO organization, model_pk
        FROM core.equipment WHERE inventory_api_id = OLD.id;
        current_category := OLD.category;
        current_manufacturer := OLD.manufacturer;
    END IF;
    IF NEW.site_id IS NOT NULL THEN
        SELECT location_id INTO site_pk FROM core.location WHERE inventory_api_id = NEW.site_id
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
    WHERE inventory_api_id = NEW.vehicle_id AND organization_id = organization;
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
        legacy_assignment := NEW.status = 'ASSIGNED' AND vehicle_pk IS NULL AND EXISTS (
            SELECT 1 FROM inventory_app.legacy_equipment
            WHERE id = NEW.id AND status = 'ASSIGNED' AND vehicle_id IS NULL
        );
        NEW.id := coalesce(NEW.id, nextval('inventory_app.equipment_api_id'));
        INSERT INTO core.equipment(organization_id, equipment_model_id, asset_tag, name, status,
            home_location_id, current_vehicle_id, inventory_api_id, inventory_location,
            inventory_parent_api_id, inventory_legacy_assignment)
        VALUES (organization, model_pk, NEW.asset_tag, NEW.name, NEW.status, site_pk, vehicle_pk,
            NEW.id, NEW.location, NEW.parent_id, legacy_assignment);
    ELSE
        UPDATE core.equipment SET equipment_model_id = model_pk, asset_tag = NEW.asset_tag, name = NEW.name,
            status = NEW.status, home_location_id = site_pk, current_vehicle_id = vehicle_pk,
            inventory_legacy_assignment = inventory_legacy_assignment AND NEW.status = 'ASSIGNED' AND vehicle_pk IS NULL,
            inventory_location = NEW.location, inventory_parent_api_id = NEW.parent_id
        WHERE inventory_api_id = OLD.id;
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER core_equipment_write INSTEAD OF INSERT OR UPDATE OR DELETE ON inventory_app.equipment
FOR EACH ROW EXECUTE FUNCTION inventory_app.write_core_equipment();

SET CONSTRAINTS ALL DEFERRED;
INSERT INTO asset_catalog(id, kind, name, parent_id, plate, latitude, longitude)
SELECT id, kind, name, NULL, plate, latitude, longitude
FROM legacy_asset_catalog WHERE kind = 'location' ORDER BY id;
INSERT INTO asset_catalog(id, kind, name, parent_id, plate, latitude, longitude)
SELECT id, kind, name, parent_id, plate, latitude, longitude
FROM legacy_asset_catalog WHERE kind = 'site' ORDER BY id;
INSERT INTO asset_catalog(id, kind, name, parent_id, plate, latitude, longitude)
SELECT id, kind, name, parent_id, plate, latitude, longitude
FROM legacy_asset_catalog WHERE kind = 'vehicle' ORDER BY id;
INSERT INTO equipment(id, asset_tag, name, location, status, parent_id, category, manufacturer, site_id, vehicle_id)
SELECT id, asset_tag, name, location, status, parent_id, category, manufacturer, site_id, vehicle_id
FROM legacy_equipment ORDER BY id;

ALTER TABLE equipment_position DROP CONSTRAINT equipment_position_equipment_id_fkey;
ALTER TABLE equipment_position ADD CONSTRAINT equipment_position_core_asset_fk
    FOREIGN KEY (equipment_id) REFERENCES core.equipment(inventory_api_id) ON DELETE CASCADE;

CREATE OR REPLACE VIEW equipment_latest_position AS
SELECT asset.id AS equipment_id, asset.asset_tag, asset.name, asset.site_id,
       position.latitude, position.longitude, position.read_at, position.place, position.source
FROM equipment AS asset
LEFT JOIN LATERAL (
    SELECT latitude, longitude, read_at, place, source FROM equipment_position
    WHERE equipment_id = asset.id ORDER BY read_at DESC, id DESC LIMIT 1
) AS position ON true;

DO $$
BEGIN
    IF EXISTS (SELECT * FROM legacy_asset_catalog EXCEPT SELECT * FROM asset_catalog)
       OR EXISTS (SELECT * FROM legacy_equipment EXCEPT SELECT * FROM equipment) THEN
        RAISE EXCEPTION 'A migração não preservou todos os cadastros, ativos ou vínculos.';
    END IF;
END $$;
