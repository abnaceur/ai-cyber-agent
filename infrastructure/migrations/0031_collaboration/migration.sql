-- F-025: the memory selected as context for each mission, with the revision and the reason it qualified.
CREATE TABLE mission_context(
  org uuid NOT NULL, mission_id uuid NOT NULL, memory_id uuid NOT NULL, revision int NOT NULL, category text NOT NULL, reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(org,mission_id,memory_id),
  FOREIGN KEY(org,mission_id) REFERENCES mission(org,id), FOREIGN KEY(org,memory_id) REFERENCES agent_memory(org,id) ON DELETE CASCADE);

-- F-027: mission participants. Exactly one of member or agent.
CREATE TABLE mission_participant(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org uuid NOT NULL, mission_id uuid NOT NULL, actor uuid, agent_id uuid,
  role text NOT NULL CHECK(role IN ('OWNER','CONTRIBUTOR','OBSERVER')), added_by uuid REFERENCES account, created_at timestamptz NOT NULL DEFAULT now(), removed_at timestamptz,
  UNIQUE(org,id), FOREIGN KEY(org,mission_id) REFERENCES mission(org,id), FOREIGN KEY(org,actor) REFERENCES membership(org,actor), FOREIGN KEY(org,agent_id) REFERENCES agent(org,id),
  CHECK((actor IS NULL)<>(agent_id IS NULL)));
CREATE UNIQUE INDEX mission_participant_member ON mission_participant(org,mission_id,actor) WHERE actor IS NOT NULL AND removed_at IS NULL;
CREATE UNIQUE INDEX mission_participant_agent ON mission_participant(org,mission_id,agent_id) WHERE agent_id IS NOT NULL AND removed_at IS NULL;
INSERT INTO mission_participant(org,mission_id,actor,role,added_by,created_at)
  SELECT m.org,m.id,m.created_by,'OWNER',m.created_by,m.created_at FROM mission m WHERE m.created_by IS NOT NULL AND EXISTS(SELECT 1 FROM membership x WHERE x.org=m.org AND x.actor=m.created_by);
INSERT INTO mission_participant(org,mission_id,agent_id,role,created_at) SELECT org,id,agent_id,'CONTRIBUTOR',created_at FROM mission;

-- F-026: typed messages with evidence references, replies and proposal decisions.
ALTER TABLE message ADD COLUMN kind text NOT NULL DEFAULT 'NOTE' CHECK(kind IN ('NOTE','PROPOSAL','CLARIFICATION_REQUEST','CLARIFICATION','REVIEW_REQUEST','INTERPRETATION')),
  ADD COLUMN evidence_ids uuid[] NOT NULL DEFAULT '{}', ADD COLUMN reply_to uuid, ADD COLUMN proposal jsonb, ADD COLUMN addressee uuid,
  ADD COLUMN status text CHECK(status IN ('OPEN','ACCEPTED','DECLINED','ANSWERED')), ADD COLUMN resolved_by uuid REFERENCES account, ADD COLUMN resolved_at timestamptz,
  ADD CONSTRAINT message_org_id UNIQUE(org,id), ADD CONSTRAINT message_reply FOREIGN KEY(org,reply_to) REFERENCES message(org,id),
  ADD CONSTRAINT message_addressee FOREIGN KEY(org,addressee) REFERENCES mission_participant(org,id),
  ADD CONSTRAINT message_status CHECK((kind IN ('PROPOSAL','CLARIFICATION_REQUEST','REVIEW_REQUEST'))=(status IS NOT NULL));
UPDATE message SET kind='INTERPRETATION' WHERE agent_id IS NOT NULL;

-- F-029: additional dependencies for tasks in a submitted plan, and the action each planned task performs.
ALTER TABLE mission_task ADD COLUMN plan_key text, ADD COLUMN action text, ADD COLUMN result jsonb, ADD COLUMN failure text,
  ADD CONSTRAINT mission_task_org_id UNIQUE(org,id);
CREATE TABLE task_dependency(
  org uuid NOT NULL, task_id uuid NOT NULL, depends_on uuid NOT NULL, PRIMARY KEY(org,task_id,depends_on),
  FOREIGN KEY(org,task_id) REFERENCES mission_task(org,id), FOREIGN KEY(org,depends_on) REFERENCES mission_task(org,id), CHECK(task_id<>depends_on));

-- F-095: versioned mission templates. A template never carries scope or permissions.
CREATE TABLE mission_template(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org uuid NOT NULL REFERENCES organization, name text NOT NULL CHECK(length(name) BETWEEN 1 AND 120),
  version int NOT NULL, objective text NOT NULL CHECK(length(objective) BETWEEN 1 AND 2000), deliverables text[] NOT NULL DEFAULT '{}', plan jsonb NOT NULL DEFAULT '[]',
  created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), retired boolean NOT NULL DEFAULT false,
  UNIQUE(org,id), UNIQUE(org,name,version), FOREIGN KEY(org,created_by) REFERENCES membership(org,actor));
ALTER TABLE mission ADD COLUMN template_id uuid, ADD COLUMN tool_id uuid, ADD CONSTRAINT mission_template FOREIGN KEY(org,template_id) REFERENCES mission_template(org,id);

-- F-039: reviewed tool manifests bound to the fixed review adapters.
CREATE TABLE tool_manifest(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org uuid NOT NULL REFERENCES organization, name text NOT NULL CHECK(name ~ '^[a-z][a-z0-9-]{1,60}$'),
  version text NOT NULL CHECK(version ~ '^\d+\.\d+\.\d+$'), adapter text NOT NULL, asset_kinds text[] NOT NULL, input_schema text NOT NULL, output_schema text NOT NULL,
  license text NOT NULL, cpu_millicores int NOT NULL CHECK(cpu_millicores BETWEEN 50 AND 4000), memory_mb int NOT NULL CHECK(memory_mb BETWEEN 32 AND 4096),
  timeout_seconds int NOT NULL CHECK(timeout_seconds BETWEEN 1 AND 600), status text NOT NULL DEFAULT 'SUBMITTED' CHECK(status IN ('SUBMITTED','APPROVED','REJECTED','RETIRED')),
  sha256 text NOT NULL, submitted_by uuid NOT NULL, reviewed_by uuid, reviewed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(org,id), UNIQUE(org,name,version), FOREIGN KEY(org,submitted_by) REFERENCES membership(org,actor), FOREIGN KEY(org,reviewed_by) REFERENCES membership(org,actor),
  CHECK(reviewed_by IS NULL OR reviewed_by<>submitted_by));
ALTER TABLE mission ADD CONSTRAINT mission_tool FOREIGN KEY(org,tool_id) REFERENCES tool_manifest(org,id);

-- F-094: integrations enabled from the shipped, reviewed catalog.
CREATE TABLE integration_enablement(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org uuid NOT NULL REFERENCES organization, integration_id text NOT NULL, version text NOT NULL,
  config jsonb NOT NULL DEFAULT '{}', linked_id uuid, enabled boolean NOT NULL DEFAULT true, enabled_by uuid NOT NULL REFERENCES account, created_at timestamptz NOT NULL DEFAULT now(),
  disabled_at timestamptz, UNIQUE(org,id));
CREATE UNIQUE INDEX integration_enablement_active ON integration_enablement(org,integration_id) WHERE enabled;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['mission_context','mission_participant','task_dependency','mission_template','tool_manifest','integration_enablement'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
    EXECUTE format('CREATE POLICY tenant ON %I USING (org = nullif(current_setting(''aegis.org'',true),'''')::uuid) WITH CHECK (org = nullif(current_setting(''aegis.org'',true),'''')::uuid)',t);
    EXECUTE format('GRANT SELECT,INSERT,UPDATE ON %I TO aegis_app',t);
  END LOOP;
END $$;

-- F-029: planned tasks run after the assessment in dependency order, so mission completion leaves them pending.
CREATE OR REPLACE FUNCTION advance_plan() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.state IN ('QUEUED','RUNNING','COMPLETED') THEN
  UPDATE mission_task SET state='COMPLETED',finished_at=coalesce(finished_at,now()) WHERE mission_id=NEW.id AND stage='authorize';
 END IF;
 IF NEW.state IN ('RUNNING','QUEUED') THEN
  UPDATE mission_task SET state=CASE WHEN NEW.state='RUNNING' THEN 'RUNNING' ELSE 'PENDING' END,attempt=NEW.attempt WHERE mission_id=NEW.id AND stage='assess';
 ELSIF NEW.state='COMPLETED' THEN
  UPDATE mission_task SET state='COMPLETED',finished_at=coalesce(finished_at,NEW.finished_at,now()) WHERE mission_id=NEW.id AND plan_key IS NULL;
 ELSIF NEW.state IN ('CANCELLED','FAILED','DENIED') THEN
  UPDATE mission_task SET state=NEW.state,finished_at=coalesce(finished_at,now()) WHERE mission_id=NEW.id AND state<>'COMPLETED';
 END IF;
 RETURN NEW;
END $$;

-- F-027: every new mission starts with its requester as owner and its agent as contributor.
CREATE FUNCTION seat_participants() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.created_by IS NOT NULL AND EXISTS(SELECT 1 FROM membership WHERE org=NEW.org AND actor=NEW.created_by) THEN
  INSERT INTO mission_participant(org,mission_id,actor,role,added_by) VALUES(NEW.org,NEW.id,NEW.created_by,'OWNER',NEW.created_by);
 END IF;
 INSERT INTO mission_participant(org,mission_id,agent_id,role) VALUES(NEW.org,NEW.id,NEW.agent_id,'CONTRIBUTOR');
 RETURN NEW;
END $$;
CREATE TRIGGER mission_participants AFTER INSERT ON mission FOR EACH ROW EXECUTE FUNCTION seat_participants();

-- F-026: messages stay append-only; only the decision columns of a proposal, request or review can change.
GRANT UPDATE(status,resolved_by,resolved_at) ON message TO aegis_app;
