ALTER TABLE core.equipment ADD parent_id bigint REFERENCES core.equipment,
 ADD CONSTRAINT ck_equipment_parent CHECK (parent_id <> equipment_id);
CREATE INDEX ix_equipment_parent ON core.equipment(parent_id) WHERE deleted_at IS NULL;

CREATE TABLE ops.position_reading (
 position_reading_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 public_id uuid UNIQUE NOT NULL DEFAULT gen_random_uuid(),
 organization_id bigint NOT NULL DEFAULT core.company() REFERENCES core.organization,
 equipment_id bigint NOT NULL REFERENCES core.equipment,
 latitude core.latitude NOT NULL,
 longitude core.longitude NOT NULL,
 source text NOT NULL CHECK(source IN ('gps','site','location')),
 place text NOT NULL,
 read_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 created_by bigint NOT NULL REFERENCES core.app_user
);
CREATE INDEX ix_position_latest ON ops.position_reading(equipment_id,read_at DESC);
CREATE TRIGGER track AFTER INSERT ON ops.position_reading
 FOR EACH ROW EXECUTE FUNCTION audit.track();
