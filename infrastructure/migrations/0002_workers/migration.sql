CREATE TABLE worker(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),org uuid NOT NULL REFERENCES organization,name text NOT NULL,token_hash text NOT NULL,enabled boolean NOT NULL DEFAULT true,heartbeat timestamptz,platform text,created_at timestamptz DEFAULT now() NOT NULL,UNIQUE(org,id));
CREATE TABLE worker_review(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),org uuid NOT NULL,worker_id uuid NOT NULL,nonce uuid NOT NULL DEFAULT gen_random_uuid(),state text NOT NULL DEFAULT 'QUEUED',lease uuid,expires timestamptz,attempt int NOT NULL DEFAULT 0,created_at timestamptz DEFAULT now() NOT NULL,FOREIGN KEY(org,worker_id) REFERENCES worker(org,id));
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['worker','worker_review'] LOOP
 EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
 EXECUTE format('CREATE POLICY tenant ON %I USING (org=nullif(current_setting(''aegis.org'',true),'''')::uuid) WITH CHECK (org=nullif(current_setting(''aegis.org'',true),'''')::uuid)',t);
 EXECUTE format('GRANT SELECT,INSERT,UPDATE ON %I TO aegis_app',t);
 END LOOP;
END $$;
