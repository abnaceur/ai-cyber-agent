-- Approval decisions: attributable denial and optional separation of requester and approver.
ALTER TABLE organization ADD COLUMN separate_approval boolean NOT NULL DEFAULT false;
ALTER TABLE mission
  ADD COLUMN denied_by uuid REFERENCES account,
  ADD COLUMN decision_reason text,
  ADD COLUMN decided_at timestamptz,
  ADD CONSTRAINT mission_single_decision CHECK (approved_by IS NULL OR denied_by IS NULL),
  ADD CONSTRAINT mission_denial_attributed CHECK ((state='DENIED')=(denied_by IS NOT NULL)),
  ADD CONSTRAINT mission_denial_reason CHECK (denied_by IS NULL OR length(btrim(decision_reason)) BETWEEN 3 AND 500);

CREATE OR REPLACE FUNCTION advance_plan() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.state IN ('QUEUED','RUNNING','COMPLETED') THEN
  UPDATE mission_task SET state='COMPLETED',finished_at=coalesce(finished_at,now()) WHERE mission_id=NEW.id AND stage='authorize';
 END IF;
 IF NEW.state IN ('RUNNING','QUEUED') THEN
  UPDATE mission_task SET state=CASE WHEN NEW.state='RUNNING' THEN 'RUNNING' ELSE 'PENDING' END,attempt=NEW.attempt WHERE mission_id=NEW.id AND stage='assess';
 ELSIF NEW.state='COMPLETED' THEN
  UPDATE mission_task SET state='COMPLETED',finished_at=coalesce(finished_at,NEW.finished_at,now()) WHERE mission_id=NEW.id;
 ELSIF NEW.state IN ('CANCELLED','FAILED','DENIED') THEN
  UPDATE mission_task SET state=NEW.state,finished_at=coalesce(finished_at,now()) WHERE mission_id=NEW.id AND state<>'COMPLETED';
 END IF;
 RETURN NEW;
END $$;
