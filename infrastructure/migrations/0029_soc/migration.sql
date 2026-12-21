-- F-053 / F-079: registered endpoint telemetry sources with their own bearer, expected reporting interval and liveness.
CREATE TABLE telemetry_source(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org uuid NOT NULL REFERENCES organization, asset_id uuid NOT NULL,
  name text NOT NULL CHECK(length(name) BETWEEN 1 AND 120), token_sha256 text NOT NULL UNIQUE CHECK(token_sha256 ~ '^[0-9a-f]{64}$'),
  interval_seconds int NOT NULL CHECK(interval_seconds BETWEEN 60 AND 86400), status text NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','REVOKED')),
  last_seen_at timestamptz, silent_since timestamptz, created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), revoked_at timestamptz,
  UNIQUE(org,id), UNIQUE(org,name), FOREIGN KEY(org,asset_id) REFERENCES asset(org,id), FOREIGN KEY(org,created_by) REFERENCES membership(org,actor),
  CHECK((status='REVOKED')=(revoked_at IS NOT NULL)));
CREATE TABLE telemetry_event(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org uuid NOT NULL, source_id uuid NOT NULL, event_id text NOT NULL CHECK(length(event_id) BETWEEN 1 AND 120),
  kind text NOT NULL CHECK(kind IN ('process','network','file','authentication','heartbeat')),
  severity text CHECK(severity IN ('LOW','MEDIUM','HIGH','CRITICAL')), summary text NOT NULL CHECK(length(summary) BETWEEN 1 AND 500),
  observed_at timestamptz NOT NULL, received_at timestamptz NOT NULL DEFAULT now(), sha256 text NOT NULL, alert_id uuid,
  UNIQUE(org,source_id,event_id), FOREIGN KEY(org,source_id) REFERENCES telemetry_source(org,id), FOREIGN KEY(org,alert_id) REFERENCES alert(org,id));
CREATE INDEX telemetry_event_recent ON telemetry_event(org,source_id,observed_at DESC);
-- Sources authenticate before any tenant is known; this returns only the binding for a matching, active digest.
CREATE FUNCTION resolve_telemetry_source(digest text) RETURNS TABLE(id uuid,org uuid,asset_id uuid,name text)
LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
  SELECT id,org,asset_id,name FROM telemetry_source WHERE token_sha256=digest AND status='ACTIVE'
$$;
REVOKE ALL ON FUNCTION resolve_telemetry_source(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION resolve_telemetry_source(text) TO aegis_app;

-- F-079: missed intervals, recoveries and observation drift are recorded as monitoring events.
CREATE TABLE monitoring_event(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org uuid NOT NULL REFERENCES organization, kind text NOT NULL CHECK(kind IN ('INTERVAL_MISSED','INTERVAL_RESUMED','DRIFT')),
  source_id uuid, asset_id uuid NOT NULL, detail jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(org,source_id) REFERENCES telemetry_source(org,id), FOREIGN KEY(org,asset_id) REFERENCES asset(org,id));

-- F-059: case assignment, decisions and closure resolution.
ALTER TABLE incident ADD COLUMN assignee uuid, ADD COLUMN resolution text CHECK(resolution IN ('TRUE_POSITIVE','FALSE_POSITIVE','BENIGN')),
  ADD COLUMN closed_at timestamptz, ADD COLUMN closed_by uuid REFERENCES account,
  ADD CONSTRAINT incident_assignee FOREIGN KEY(org,assignee) REFERENCES membership(org,actor),
  ADD CONSTRAINT incident_closure CHECK((state='CLOSED')=(closed_at IS NOT NULL) AND (resolution IS NULL OR state='CLOSED'));
UPDATE incident SET closed_at=created_at WHERE state='CLOSED';
ALTER TABLE alert ADD COLUMN dismissed_reason text CHECK(length(dismissed_reason) BETWEEN 3 AND 500), ADD COLUMN triaged_by uuid REFERENCES account,
  ADD COLUMN telemetry_source_id uuid, ADD CONSTRAINT alert_telemetry_source FOREIGN KEY(org,telemetry_source_id) REFERENCES telemetry_source(org,id);
CREATE TABLE incident_event(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org uuid NOT NULL, incident_id uuid NOT NULL,
  kind text NOT NULL CHECK(kind IN ('OPENED','ASSIGNED','NOTE','CONTAINMENT','ESCALATION','ALERT_LINKED','CLOSED')),
  body text CHECK(length(body)<=2000), actor uuid REFERENCES account, created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(org,incident_id) REFERENCES incident(org,id));
INSERT INTO incident_event(org,incident_id,kind,body,actor,created_at) SELECT org,id,'OPENED',title,owner,created_at FROM incident;

-- F-034: durable mission and task transitions, written by the database whatever process changed the row.
CREATE TABLE activity_event(
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, org uuid NOT NULL, agent_id uuid NOT NULL, mission_id uuid NOT NULL, task_id uuid,
  subject text NOT NULL CHECK(subject IN ('mission','task')), stage text, from_state text, to_state text NOT NULL, attempt int,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE INDEX activity_event_agent ON activity_event(org,agent_id,id DESC);
-- Runs as the migration owner so transitions are recorded even from cross-organization control paths.
CREATE FUNCTION record_mission_activity() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF TG_OP='INSERT' OR NEW.state IS DISTINCT FROM OLD.state THEN
    INSERT INTO activity_event(org,agent_id,mission_id,subject,from_state,to_state)
    VALUES(NEW.org,NEW.agent_id,NEW.id,'mission',CASE WHEN TG_OP='UPDATE' THEN OLD.state END,NEW.state);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER mission_activity AFTER INSERT OR UPDATE OF state ON mission FOR EACH ROW EXECUTE FUNCTION record_mission_activity();
-- Runs as the migration owner so transitions are recorded even from cross-organization control paths.
CREATE FUNCTION record_task_activity() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF TG_OP='INSERT' OR NEW.state IS DISTINCT FROM OLD.state OR NEW.attempt IS DISTINCT FROM OLD.attempt THEN
    INSERT INTO activity_event(org,agent_id,mission_id,task_id,subject,stage,from_state,to_state,attempt)
    VALUES(NEW.org,NEW.agent_id,NEW.mission_id,NEW.id,'task',NEW.stage,CASE WHEN TG_OP='UPDATE' THEN OLD.state END,NEW.state,NEW.attempt);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER task_activity AFTER INSERT OR UPDATE OF state,attempt ON mission_task FOR EACH ROW EXECUTE FUNCTION record_task_activity();
-- History before this migration is summarized from the current rows.
INSERT INTO activity_event(org,agent_id,mission_id,subject,to_state,created_at) SELECT org,agent_id,id,'mission',state,created_at FROM mission;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['telemetry_source','telemetry_event','monitoring_event','incident_event','activity_event'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
    EXECUTE format('CREATE POLICY tenant ON %I USING (org = nullif(current_setting(''aegis.org'',true),'''')::uuid) WITH CHECK (org = nullif(current_setting(''aegis.org'',true),'''')::uuid)',t);
    EXECUTE format('GRANT SELECT,INSERT ON %I TO aegis_app',t);
  END LOOP;
END $$;
GRANT UPDATE ON telemetry_source,telemetry_event TO aegis_app;
