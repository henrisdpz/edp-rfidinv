CREATE TABLE ops.inventory_schedule (
 inventory_schedule_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 organization_id bigint NOT NULL REFERENCES core.organization,
 location_id bigint NOT NULL REFERENCES core.location,
 zone_id bigint REFERENCES core.location_zone,
 frequency_days int NOT NULL CHECK (frequency_days>0),
 next_due_on date NOT NULL,
 responsible_person_id bigint REFERENCES core.person NOT NULL,
 deleted_at timestamptz
);
CREATE INDEX ix_due ON ops.inventory_schedule(next_due_on) WHERE deleted_at IS NULL;
