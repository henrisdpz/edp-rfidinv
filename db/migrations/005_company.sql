INSERT INTO core.organization(legal_name,settings) VALUES ('EDP','{"missing_sessions":3,"missing_days":30}');
CREATE UNIQUE INDEX one_company ON core.organization ((true));
CREATE FUNCTION core.company() RETURNS bigint LANGUAGE sql STABLE AS
'SELECT organization_id FROM core.organization';
DO $$ DECLARE r record;
BEGIN
 FOR r IN SELECT table_schema s,table_name t FROM information_schema.columns
 WHERE table_schema IN ('core','ops','rfid') AND column_name='organization_id' AND table_name<>'organization'
 LOOP
 EXECUTE format('ALTER TABLE %I.%I ALTER organization_id SET DEFAULT core.company()',r.s,r.t);
 END LOOP;
END $$;
