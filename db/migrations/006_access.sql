ALTER TABLE core.app_user ADD otp_secret text;
CREATE TABLE core.login_session (
 digest text PRIMARY KEY, app_user_id bigint NOT NULL REFERENCES core.app_user,
 expires_at timestamptz DEFAULT now()+interval '8 hours'
);
CREATE FUNCTION audit.track() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO audit.audit_log(table_schema,table_name,record_pk,action,old_data,new_data,changed_by,request_id)
 VALUES(TG_TABLE_SCHEMA,TG_TABLE_NAME,coalesce(NEW.public_id,OLD.public_id)::text,TG_OP::audit.action_type,
 to_jsonb(OLD),to_jsonb(NEW),nullif(current_setting('app.actor',true),'')::bigint,
 nullif(current_setting('app.request',true),'')::uuid);
 RETURN NULL;
END $$;
CREATE FUNCTION core.touch() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at=now(); RETURN NEW; END $$;
DO $$ DECLARE r record;
BEGIN
 FOR r IN SELECT table_schema s,table_name t,bool_or(column_name='public_id') has_uuid,
 bool_or(column_name='updated_at') touched,bool_or(column_name='deleted_at') soft
 FROM information_schema.columns WHERE table_schema IN ('core','ops','rfid','audit')
 AND table_name NOT IN ('read_event','reader_heartbeat','login_session')
 GROUP BY 1,2 LOOP
 IF NOT r.has_uuid THEN
 EXECUTE format('ALTER TABLE %I.%I ADD public_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid()',r.s,r.t);
 END IF;
 IF r.touched THEN
 EXECUTE format('CREATE TRIGGER touch BEFORE UPDATE ON %I.%I FOR EACH ROW EXECUTE FUNCTION core.touch()',r.s,r.t);
 END IF;
 IF NOT r.soft AND r.t IN ('equipment_kit_item','vehicle_compartment','location_zone','equipment_kit','equipment_model','equipment_category') THEN
 EXECUTE format('ALTER TABLE %I.%I ADD deleted_at timestamptz',r.s,r.t);
 END IF;
 IF r.t IN ('equipment','vehicle','tag_binding','equipment_assignment','alert','scan_result','vehicle_location_assignment','maintenance_order') THEN
 EXECUTE format('CREATE TRIGGER track AFTER INSERT OR UPDATE OR DELETE ON %I.%I FOR EACH ROW EXECUTE FUNCTION audit.track()',r.s,r.t);
 END IF;
 END LOOP;
END $$;
