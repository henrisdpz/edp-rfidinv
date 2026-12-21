-- Assigned assets follow the current vehicle; last_seen_* remains physical evidence.
CREATE FUNCTION core.follow_vehicle() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 UPDATE core.equipment SET current_location_id=NEW.current_location_id,current_zone_id=NEW.current_zone_id
 WHERE current_vehicle_id=NEW.vehicle_id AND deleted_at IS NULL;
 RETURN NEW;
END $$;
CREATE TRIGGER follow_vehicle AFTER UPDATE OF current_location_id,current_zone_id ON core.vehicle
 FOR EACH ROW WHEN (OLD.current_location_id IS DISTINCT FROM NEW.current_location_id OR OLD.current_zone_id IS DISTINCT FROM NEW.current_zone_id)
 EXECUTE FUNCTION core.follow_vehicle();
CREATE INDEX ix_equipment_zone ON core.equipment(current_zone_id);
CREATE INDEX ix_session_expiry ON core.login_session(expires_at);
CREATE INDEX ix_session_actor ON core.login_session(app_user_id);
CREATE INDEX ix_schedule_site ON ops.inventory_schedule(location_id,zone_id);
CREATE INDEX ix_schedule_owner ON ops.inventory_schedule(responsible_person_id);
