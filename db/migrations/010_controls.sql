ALTER TABLE core.app_user
 ADD scope_site bigint REFERENCES core.location,
 ADD scope_zone bigint REFERENCES core.location_zone,
 ADD custom_role text,
 ADD preferences jsonb NOT NULL DEFAULT '{}',
 ADD pending_otp text,
 ADD CHECK (scope_zone IS NULL OR scope_site IS NOT NULL);
ALTER TABLE core.login_session ADD started_at timestamptz DEFAULT now();
CREATE TABLE core.login_history (
 app_user_id bigint NOT NULL REFERENCES core.app_user,
 logged_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX login_by_user ON core.login_history(app_user_id,logged_at DESC);
ALTER TABLE core.organization ADD last_job_at timestamptz;
ALTER TABLE rfid.reader ADD queue_depth integer;
CREATE UNIQUE INDEX unique_oidc_subject ON core.app_user(external_subject)
 WHERE external_subject IS NOT NULL AND deleted_at IS NULL;
ALTER TABLE ops.maintenance_order ADD custom_type text;
