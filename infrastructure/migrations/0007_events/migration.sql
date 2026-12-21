CREATE TABLE outbox(id uuid PRIMARY KEY,org uuid NOT NULL REFERENCES organization,topic text NOT NULL,subject text NOT NULL,created_at timestamptz NOT NULL,attempts int NOT NULL DEFAULT 0,available_at timestamptz NOT NULL DEFAULT now(),delivered boolean NOT NULL DEFAULT false,dead boolean NOT NULL DEFAULT false,UNIQUE(org,id));
CREATE INDEX outbox_pending ON outbox(org,available_at) WHERE NOT delivered AND NOT dead;
CREATE FUNCTION enqueue_audit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO outbox(id,org,topic,subject,created_at) VALUES(NEW.id,NEW.org,NEW.action,NEW.subject,NEW.created_at);
 RETURN NEW;
END $$;
CREATE TRIGGER audit_outbox AFTER INSERT ON audit_event FOR EACH ROW EXECUTE FUNCTION enqueue_audit();
CREATE TABLE notification(id uuid PRIMARY KEY,org uuid NOT NULL,action text NOT NULL,subject text NOT NULL,acknowledged boolean NOT NULL DEFAULT false,created_at timestamptz DEFAULT now() NOT NULL,FOREIGN KEY(org,id) REFERENCES outbox(org,id));
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['outbox','notification'] LOOP
 EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
 EXECUTE format('CREATE POLICY tenant ON %I USING(org=nullif(current_setting(''aegis.org'',true),'''')::uuid) WITH CHECK(org=nullif(current_setting(''aegis.org'',true),'''')::uuid)',t);
 EXECUTE format('GRANT SELECT,INSERT,UPDATE ON %I TO aegis_app',t);
 END LOOP;
END $$;
