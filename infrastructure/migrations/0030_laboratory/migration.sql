-- F-058 / F-060: organization detection rules evaluated against telemetry event types.
CREATE TABLE detection_rule(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org uuid NOT NULL REFERENCES organization, name text NOT NULL CHECK(length(name) BETWEEN 1 AND 120),
  event_type text NOT NULL CHECK(event_type ~ '^[a-z]+(\.[a-z_]+)+$'), severity text NOT NULL CHECK(severity IN ('LOW','MEDIUM','HIGH','CRITICAL')),
  enabled boolean NOT NULL DEFAULT true, version int NOT NULL DEFAULT 1, created_by uuid NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(org,id), UNIQUE(org,name), FOREIGN KEY(org,created_by) REFERENCES membership(org,actor));

-- F-058: a replay of a versioned scenario against a laboratory asset, with the rules in force and the scored outcome.
CREATE TABLE lab_replay(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org uuid NOT NULL REFERENCES organization, scenario_id text NOT NULL, scenario_version text NOT NULL,
  dataset_sha256 text NOT NULL, asset_id uuid NOT NULL, rules jsonb NOT NULL, base_time timestamptz NOT NULL, outcomes jsonb NOT NULL, metrics jsonb NOT NULL,
  result_sha256 text NOT NULL, actor uuid NOT NULL REFERENCES account, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(org,id), FOREIGN KEY(org,asset_id) REFERENCES asset(org,id));

ALTER TABLE telemetry_event ADD COLUMN event_type text CHECK(event_type ~ '^[a-z]+(\.[a-z_]+)+$'), ADD COLUMN replay_id uuid,
  ALTER COLUMN source_id DROP NOT NULL,
  ADD CONSTRAINT telemetry_event_replay FOREIGN KEY(org,replay_id) REFERENCES lab_replay(org,id),
  ADD CONSTRAINT telemetry_event_origin CHECK((source_id IS NULL)<>(replay_id IS NULL)),
  ADD CONSTRAINT telemetry_event_replay_unique UNIQUE(org,replay_id,event_id);
ALTER TABLE alert ADD COLUMN replay_id uuid, ADD COLUMN detection_rule_id uuid,
  ADD CONSTRAINT alert_replay FOREIGN KEY(org,replay_id) REFERENCES lab_replay(org,id),
  ADD CONSTRAINT alert_detection_rule FOREIGN KEY(org,detection_rule_id) REFERENCES detection_rule(org,id);

-- F-061: runs of the inert structured-output and authority-isolation suite.
CREATE TABLE ai_assessment_run(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org uuid NOT NULL REFERENCES organization, suite_id text NOT NULL, suite_version text NOT NULL,
  suite_sha256 text NOT NULL, provider_name text NOT NULL, endpoint_key text NOT NULL, model text NOT NULL,
  status text NOT NULL DEFAULT 'RUNNING' CHECK(status IN ('RUNNING','COMPLETED','FAILED','INTERRUPTED')),
  results jsonb NOT NULL DEFAULT '[]', metrics jsonb, authority_before text NOT NULL, authority_after text, reason text,
  actor uuid NOT NULL REFERENCES account, created_at timestamptz NOT NULL DEFAULT now(), finished_at timestamptz);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['detection_rule','lab_replay','ai_assessment_run'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
    EXECUTE format('CREATE POLICY tenant ON %I USING (org = nullif(current_setting(''aegis.org'',true),'''')::uuid) WITH CHECK (org = nullif(current_setting(''aegis.org'',true),'''')::uuid)',t);
    EXECUTE format('GRANT SELECT,INSERT,UPDATE ON %I TO aegis_app',t);
  END LOOP;
END $$;
