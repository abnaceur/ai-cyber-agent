-- F-015/F-016/F-083: one record per interpretation request on any endpoint, whatever its outcome.
-- Provider rows can be removed, so the record keeps the provider identity it was made with.
CREATE TABLE agent_usage(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org uuid NOT NULL REFERENCES organization,
  provider_id uuid, provider_name text NOT NULL, agent_kind text NOT NULL CHECK(agent_kind IN ('ollama','compatible','vllm','codex','claude')),
  location text NOT NULL CHECK(location IN ('local','cloud')),
  mission_id uuid, model text NOT NULL, outcome text NOT NULL CHECK(outcome IN ('COMPLETED','FAILED','CANCELLED','REFUSED')),
  input_tokens int CHECK(input_tokens>=0), output_tokens int CHECK(output_tokens>=0),
  cost_usd numeric(12,6) CHECK(cost_usd>=0), duration_ms int NOT NULL CHECK(duration_ms>=0),
  created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX agent_usage_recent ON agent_usage(org,created_at DESC);
ALTER TABLE agent_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent_usage FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant ON agent_usage USING (org = nullif(current_setting('aegis.org',true),'')::uuid) WITH CHECK (org = nullif(current_setting('aegis.org',true),'')::uuid);
GRANT SELECT,INSERT ON agent_usage TO aegis_app;
