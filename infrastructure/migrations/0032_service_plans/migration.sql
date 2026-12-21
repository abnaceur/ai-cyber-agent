-- F-091: each organization is on a service plan from the shipped catalog. Self-hosted has no quotas, so existing tenants are unaffected.
ALTER TABLE organization ADD COLUMN plan_id text NOT NULL DEFAULT 'self-hosted', ADD COLUMN plan_changed_at timestamptz;

-- F-092: immutable invoices, one per organization and billing period.
CREATE TABLE invoice(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org uuid NOT NULL REFERENCES organization, period text NOT NULL CHECK(period ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  plan_id text NOT NULL, plan_version text NOT NULL, currency text NOT NULL, lines jsonb NOT NULL, total_cents bigint NOT NULL CHECK(total_cents>=0),
  usage jsonb NOT NULL, sha256 text NOT NULL, created_by uuid NOT NULL REFERENCES account, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(org,id), UNIQUE(org,period));
CREATE FUNCTION invoice_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Invoices are immutable'; END $$;
CREATE TRIGGER invoice_immutable BEFORE UPDATE OR DELETE ON invoice FOR EACH ROW EXECUTE FUNCTION invoice_immutable();
ALTER TABLE invoice ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoice FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant ON invoice USING (org = nullif(current_setting('aegis.org',true),'')::uuid) WITH CHECK (org = nullif(current_setting('aegis.org',true),'')::uuid);
GRANT SELECT,INSERT ON invoice TO aegis_app;
