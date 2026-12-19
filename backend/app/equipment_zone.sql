ALTER TABLE core.equipment ADD COLUMN inventory_zone_id bigint
    REFERENCES core.location_zone(location_zone_id) ON DELETE SET NULL;

CREATE INDEX ix_equipment_inventory_zone ON core.equipment(inventory_zone_id)
WHERE deleted_at IS NULL AND inventory_zone_id IS NOT NULL;

CREATE FUNCTION inventory_app.clear_mismatched_equipment_zone() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.inventory_zone_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM core.location_zone
        WHERE location_zone_id = NEW.inventory_zone_id AND deleted_at IS NULL
          AND location_id = coalesce(NEW.current_location_id, NEW.home_location_id)
    ) THEN
        NEW.inventory_zone_id := NULL;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER clear_mismatched_equipment_zone
BEFORE UPDATE OF home_location_id, current_location_id ON core.equipment
FOR EACH ROW EXECUTE FUNCTION inventory_app.clear_mismatched_equipment_zone();
