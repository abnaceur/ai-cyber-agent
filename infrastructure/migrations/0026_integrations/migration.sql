-- F-093 scoped API credentials and signed webhooks; F-080/F-081 per-member notification preferences.
CREATE TABLE api_credential(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org uuid NOT NULL REFERENCES organization,
  name text NOT NULL CHECK(length(name) BETWEEN 1 AND 120), token_sha256 text NOT NULL UNIQUE CHECK(token_sha256 ~ '^[0-9a-f]{64}$'),
  scopes text[] NOT NULL CHECK(cardinality(scopes) BETWEEN 1 AND 9 AND scopes <@ ARRAY['workspace.read','evidence.read','report.read','auditlog.read','asset.create','mission.create','finding.review','message.create','report.generate']),
  created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL,
  last_used_at timestamptz, revoked_at timestamptz, revoked_by uuid REFERENCES account,
  FOREIGN KEY(org,created_by) REFERENCES membership(org,actor), CHECK(expires_at>created_at AND expires_at<=created_at+interval '366 days'));
CREATE TABLE webhook_endpoint(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org uuid NOT NULL REFERENCES organization,
  name text NOT NULL CHECK(length(name) BETWEEN 1 AND 120), url text NOT NULL CHECK(url ~ '^https://[^/?#@[:space:]]+(/[^[:space:]]*)?$' AND length(url)<=500),
  topics text[] NOT NULL CHECK(cardinality(topics) BETWEEN 1 AND 20), secret_ciphertext bytea NOT NULL, secret_version int NOT NULL DEFAULT 1,
  enabled boolean NOT NULL DEFAULT true, enabled_at timestamptz NOT NULL DEFAULT now(), created_by uuid NOT NULL REFERENCES account, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(org,id));
CREATE TABLE webhook_delivery(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org uuid NOT NULL, endpoint_id uuid NOT NULL, event_id uuid NOT NULL, topic text NOT NULL,
  status text NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','DELIVERED','DEAD')), attempts int NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(), last_status int, last_error text CHECK(length(last_error)<=200),
  delivered_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(org,endpoint_id) REFERENCES webhook_endpoint(org,id), FOREIGN KEY(org,event_id) REFERENCES outbox(org,id),
  UNIQUE(endpoint_id,event_id));
CREATE INDEX webhook_due ON webhook_delivery(next_attempt_at) WHERE status='PENDING';
CREATE TABLE notification_preference(
  org uuid NOT NULL, actor uuid NOT NULL, topic text NOT NULL CHECK(topic ~ '^[a-z_]+(\.[a-z_]+)+$'), muted boolean NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(org,actor,topic), FOREIGN KEY(org,actor) REFERENCES membership(org,actor));
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['api_credential','webhook_endpoint','webhook_delivery','notification_preference'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
    EXECUTE format('CREATE POLICY tenant ON %I USING (org = nullif(current_setting(''aegis.org'',true),'''')::uuid) WITH CHECK (org = nullif(current_setting(''aegis.org'',true),'''')::uuid)',t);
    EXECUTE format('GRANT SELECT,INSERT,UPDATE ON %I TO aegis_app',t);
  END LOOP;
END $$;
GRANT DELETE ON notification_preference TO aegis_app;
-- Bearer credentials are resolved before a tenant is known: a narrow definer function returns only the matching active credential.
CREATE FUNCTION resolve_api_credential(digest text) RETURNS TABLE(id uuid,org uuid,created_by uuid,scopes text[])
LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
  SELECT id,org,created_by,scopes FROM api_credential WHERE token_sha256=digest AND revoked_at IS NULL AND expires_at>now()
$$;
REVOKE ALL ON FUNCTION resolve_api_credential(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION resolve_api_credential(text) TO aegis_app;
