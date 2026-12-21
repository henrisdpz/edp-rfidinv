ALTER TABLE rfid.reader ADD last_sync_at timestamptz, ADD app_version text,
 ALTER reader_type SET DEFAULT 'HANDHELD';
ALTER TABLE rfid.scan_session ADD include_vehicles boolean NOT NULL DEFAULT false,
 ADD summary jsonb, ADD signature text;
ALTER TABLE core.equipment ADD current_zone_id bigint REFERENCES core.location_zone;
ALTER TABLE rfid.tag_binding ADD CONSTRAINT ex_tag_owner EXCLUDE USING gist
 (tag_id WITH =, tstzrange(bound_at, unbound_at) WITH &&);
ALTER TABLE ops.equipment_assignment ADD CONSTRAINT ex_vehicle_owner EXCLUDE USING gist
 (equipment_id WITH =, tstzrange(assigned_at, unassigned_at) WITH &&);
