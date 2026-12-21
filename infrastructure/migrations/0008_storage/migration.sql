CREATE TABLE evidence_artifact(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),org uuid NOT NULL,evidence_id uuid NOT NULL,object_key text NOT NULL,sha256 text NOT NULL,created_at timestamptz DEFAULT now() NOT NULL,FOREIGN KEY(org,evidence_id) REFERENCES evidence(org,id),UNIQUE(org,evidence_id),UNIQUE(org,object_key));
ALTER TABLE evidence_artifact ENABLE ROW LEVEL SECURITY;
ALTER TABLE evidence_artifact FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant ON evidence_artifact USING(org=nullif(current_setting('aegis.org',true),'')::uuid) WITH CHECK(org=nullif(current_setting('aegis.org',true),'')::uuid);
GRANT SELECT,INSERT ON evidence_artifact TO aegis_app;
ALTER TABLE provider ADD COLUMN credential_ref text;
