ALTER TABLE audit_event
  ADD COLUMN hash_version smallint NOT NULL DEFAULT 1,
  ADD COLUMN correlation_id uuid,
  ADD CONSTRAINT audit_hash_format CHECK (
    (hash_version=1 AND correlation_id IS NULL) OR
    (hash_version=2 AND correlation_id IS NOT NULL)
  );
GRANT USAGE ON SEQUENCE audit_event_seq_seq TO aegis_app;
CREATE UNIQUE INDEX audit_tenant_sequence ON audit_event(org,seq);
ALTER TABLE outbox ADD COLUMN correlation_id uuid;
CREATE OR REPLACE FUNCTION enqueue_audit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO outbox(id,org,topic,subject,created_at,correlation_id)
  VALUES(NEW.id,NEW.org,NEW.action,NEW.subject,NEW.created_at,NEW.correlation_id);
  RETURN NEW;
END $$;
