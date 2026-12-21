-- F-019, F-083. A removed reservation and its final, immutable usage record share a transaction.
ALTER TABLE provider ADD COLUMN review_generation bigint NOT NULL DEFAULT 0;
CREATE TABLE review_request(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org uuid NOT NULL REFERENCES organization,
  provider_id uuid NOT NULL, provider_name text NOT NULL,
  agent_kind text NOT NULL CHECK(agent_kind IN ('ollama','compatible','vllm','codex','claude')),
  location text NOT NULL CHECK(location IN ('local','cloud')),
  mission_id uuid NOT NULL, model text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (org,mission_id) REFERENCES mission(org,id)
);
CREATE INDEX review_request_recent ON review_request(org,created_at);
ALTER TABLE review_request ENABLE ROW LEVEL SECURITY;
ALTER TABLE review_request FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant ON review_request USING (org=nullif(current_setting('aegis.org',true),'')::uuid)
 WITH CHECK (org=nullif(current_setting('aegis.org',true),'')::uuid);
GRANT SELECT,INSERT,DELETE ON review_request TO aegis_app;
