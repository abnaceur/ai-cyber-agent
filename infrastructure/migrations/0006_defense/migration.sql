CREATE TABLE incident(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),org uuid NOT NULL REFERENCES organization,title text NOT NULL,state text NOT NULL DEFAULT 'OPEN',owner uuid NOT NULL REFERENCES account,created_at timestamptz DEFAULT now() NOT NULL,UNIQUE(org,id));
CREATE TABLE alert(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),org uuid NOT NULL REFERENCES organization,source text NOT NULL,event_id text NOT NULL,asset_id uuid NOT NULL,title text NOT NULL,severity text NOT NULL,observed_at timestamptz NOT NULL,incident_id uuid,state text NOT NULL DEFAULT 'NEW',created_at timestamptz DEFAULT now() NOT NULL,FOREIGN KEY(org,asset_id) REFERENCES asset(org,id),FOREIGN KEY(org,incident_id) REFERENCES incident(org,id),UNIQUE(org,source,event_id));
CREATE TABLE coverage_run(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),org uuid NOT NULL REFERENCES organization,scenario text NOT NULL,version text NOT NULL,dataset_hash text NOT NULL,observed jsonb NOT NULL,metrics jsonb NOT NULL,actor uuid NOT NULL REFERENCES account,created_at timestamptz DEFAULT now() NOT NULL);
CREATE TABLE risk(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),org uuid NOT NULL REFERENCES organization,finding_id uuid NOT NULL,owner uuid NOT NULL REFERENCES account,impact int NOT NULL CHECK(impact BETWEEN 1 AND 5),likelihood int NOT NULL CHECK(likelihood BETWEEN 1 AND 5),treatment text NOT NULL,accept_until timestamptz,created_at timestamptz DEFAULT now() NOT NULL,FOREIGN KEY(org,finding_id) REFERENCES finding(org,id),UNIQUE(org,finding_id));
CREATE TABLE knowledge_document(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),org uuid NOT NULL REFERENCES organization,source_url text NOT NULL,title text NOT NULL,body text NOT NULL,source_version text NOT NULL,published_at timestamptz NOT NULL,license text NOT NULL,sha256 text NOT NULL,created_at timestamptz DEFAULT now() NOT NULL,UNIQUE(org,source_url,source_version),CHECK(encode(digest(body,'sha256'),'hex')=sha256));
CREATE INDEX knowledge_search ON knowledge_document USING gin(to_tsvector('english',title || ' ' || body));
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['incident','alert','coverage_run','risk','knowledge_document'] LOOP
 EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
 EXECUTE format('CREATE POLICY tenant ON %I USING (org=nullif(current_setting(''aegis.org'',true),'''')::uuid) WITH CHECK (org=nullif(current_setting(''aegis.org'',true),'''')::uuid)',t);
 EXECUTE format('GRANT SELECT,INSERT ON %I TO aegis_app',t);
 END LOOP;
END $$;
GRANT UPDATE ON incident,alert,risk TO aegis_app;
