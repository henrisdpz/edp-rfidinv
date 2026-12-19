ALTER TABLE core.equipment
    ADD COLUMN inventory_status_before_maintenance core.equipment_status;

CREATE FUNCTION inventory_app.sync_equipment_maintenance(asset_id bigint) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
    PERFORM 1 FROM core.equipment
    WHERE equipment_id = asset_id AND deleted_at IS NULL FOR UPDATE;
    IF NOT FOUND THEN
        RETURN;
    END IF;

    IF EXISTS (
        SELECT 1 FROM ops.maintenance_order
        WHERE equipment_id = asset_id AND status = 'IN_PROGRESS' AND deleted_at IS NULL
    ) THEN
        UPDATE core.equipment
        SET inventory_status_before_maintenance = status, status = 'IN_MAINTENANCE'
        WHERE equipment_id = asset_id AND inventory_status_before_maintenance IS NULL;
    ELSE
        UPDATE core.equipment
        SET status = CASE
                WHEN inventory_status_before_maintenance = 'ASSIGNED' AND current_vehicle_id IS NULL
                THEN 'IN_STOCK'::core.equipment_status
                ELSE inventory_status_before_maintenance
            END,
            inventory_status_before_maintenance = NULL
        WHERE equipment_id = asset_id AND inventory_status_before_maintenance IS NOT NULL;
    END IF;
END;
$$;

CREATE FUNCTION inventory_app.sync_maintenance_order() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    previous_asset bigint;
    next_asset bigint;
    asset_id bigint;
BEGIN
    IF TG_OP <> 'INSERT' THEN
        previous_asset := OLD.equipment_id;
    END IF;
    IF TG_OP <> 'DELETE' THEN
        next_asset := NEW.equipment_id;
    END IF;
    FOR asset_id IN
        SELECT DISTINCT id FROM unnest(ARRAY[previous_asset, next_asset]) AS assets(id)
        WHERE id IS NOT NULL ORDER BY id
    LOOP
        PERFORM inventory_app.sync_equipment_maintenance(asset_id);
    END LOOP;
    RETURN NULL;
END;
$$;

CREATE TRIGGER sync_maintenance_order
AFTER INSERT OR UPDATE OF equipment_id, status, deleted_at OR DELETE ON ops.maintenance_order
FOR EACH ROW EXECUTE FUNCTION inventory_app.sync_maintenance_order();

CREATE FUNCTION inventory_app.protect_maintenance_status() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.inventory_status_before_maintenance IS NOT NULL
        AND NEW.inventory_status_before_maintenance IS NOT NULL
        AND NEW.status <> 'IN_MAINTENANCE' THEN
        RAISE EXCEPTION 'Conclua ou cancele as ordens em execução antes de alterar a situação do equipamento.'
            USING ERRCODE = '23514', CONSTRAINT = 'ck_equipment_status_managed_by_maintenance';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER protect_maintenance_status
BEFORE UPDATE OF status ON core.equipment
FOR EACH ROW EXECUTE FUNCTION inventory_app.protect_maintenance_status();

SELECT inventory_app.sync_equipment_maintenance(equipment_id)
FROM (
    SELECT DISTINCT equipment_id FROM ops.maintenance_order
    WHERE status = 'IN_PROGRESS' AND equipment_id IS NOT NULL AND deleted_at IS NULL
) AS active_maintenance;
