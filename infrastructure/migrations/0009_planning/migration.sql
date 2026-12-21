CREATE TABLE mission_task(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),org uuid NOT NULL,mission_id uuid NOT NULL,agent_id uuid NOT NULL,stage text NOT NULL,state text NOT NULL DEFAULT 'PENDING',depends_on uuid,attempt int NOT NULL DEFAULT 0,timeout_seconds int NOT NULL DEFAULT 20,idempotency_key text NOT NULL UNIQUE,cancellation_token uuid NOT NULL DEFAULT gen_random_uuid(),output_schema text NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),finished_at timestamptz,FOREIGN KEY(org,mission_id) REFERENCES mission(org,id),FOREIGN KEY(org,agent_id) REFERENCES agent(org,id),UNIQUE(org,mission_id,id),FOREIGN KEY(org,mission_id,depends_on) REFERENCES mission_task(org,mission_id,id),UNIQUE(mission_id,stage));
CREATE TABLE schedule(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),org uuid NOT NULL,title text NOT NULL,template_id uuid NOT NULL,issuer uuid NOT NULL REFERENCES account,interval_minutes int NOT NULL CHECK(interval_minutes BETWEEN 1 AND 43200),next_run timestamptz NOT NULL,enabled boolean NOT NULL DEFAULT true,last_run timestamptz,created_at timestamptz NOT NULL DEFAULT now(),FOREIGN KEY(org,template_id) REFERENCES mission(org,id),UNIQUE(org,id));
ALTER TABLE mission ADD COLUMN schedule_id uuid,ADD COLUMN scheduled_for timestamptz,ADD CONSTRAINT schedule_link FOREIGN KEY(org,schedule_id) REFERENCES schedule(org,id),ADD UNIQUE(schedule_id,scheduled_for);
CREATE INDEX schedule_due ON schedule(org,next_run) WHERE enabled;
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['mission_task','schedule'] LOOP
 EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
 EXECUTE format('CREATE POLICY tenant ON %I USING(org=nullif(current_setting(''aegis.org'',true),'''')::uuid) WITH CHECK(org=nullif(current_setting(''aegis.org'',true),'''')::uuid)',t);
 EXECUTE format('GRANT SELECT,INSERT,UPDATE ON %I TO aegis_app',t);
 END LOOP;
END $$;
CREATE FUNCTION assign_plan() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE approval uuid; assessment uuid;
BEGIN
 INSERT INTO mission_task(org,mission_id,agent_id,stage,idempotency_key,output_schema)
 VALUES(NEW.org,NEW.id,NEW.agent_id,'authorize',NEW.id::text||'/authorize','approval.v1') RETURNING id INTO approval;
 INSERT INTO mission_task(org,mission_id,agent_id,stage,depends_on,idempotency_key,output_schema)
 VALUES(NEW.org,NEW.id,NEW.agent_id,'assess',approval,NEW.id::text||'/assess','observations.v1') RETURNING id INTO assessment;
 INSERT INTO mission_task(org,mission_id,agent_id,stage,depends_on,idempotency_key,output_schema)
 VALUES(NEW.org,NEW.id,NEW.agent_id,'publish',assessment,NEW.id::text||'/publish','evidence.v1');
 RETURN NEW;
END $$;
CREATE TRIGGER mission_plan AFTER INSERT ON mission FOR EACH ROW EXECUTE FUNCTION assign_plan();
CREATE FUNCTION advance_plan() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.state IN ('QUEUED','RUNNING','COMPLETED') THEN
  UPDATE mission_task SET state='COMPLETED',finished_at=coalesce(finished_at,now()) WHERE mission_id=NEW.id AND stage='authorize';
 END IF;
 IF NEW.state IN ('RUNNING','QUEUED') THEN
  UPDATE mission_task SET state=CASE WHEN NEW.state='RUNNING' THEN 'RUNNING' ELSE 'PENDING' END,attempt=NEW.attempt WHERE mission_id=NEW.id AND stage='assess';
 ELSIF NEW.state='COMPLETED' THEN
  UPDATE mission_task SET state='COMPLETED',finished_at=coalesce(finished_at,NEW.finished_at,now()) WHERE mission_id=NEW.id;
 ELSIF NEW.state IN ('CANCELLED','FAILED') THEN
  UPDATE mission_task SET state=NEW.state,finished_at=coalesce(finished_at,now()) WHERE mission_id=NEW.id AND state<>'COMPLETED';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER mission_tree_state AFTER UPDATE OF state ON mission FOR EACH ROW EXECUTE FUNCTION advance_plan();
-- Previous releases did not persist task timing. Preserve that distinction.
INSERT INTO mission_task(org,mission_id,agent_id,stage,state,attempt,idempotency_key,output_schema,created_at,finished_at)
 SELECT org,id,agent_id,'legacy review',state,attempt,id::text||'/legacy','evidence.v1',created_at,finished_at FROM mission;
