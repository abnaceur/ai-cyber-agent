-- F-071: corrective actions on findings, with owners, due dates and a status history.
CREATE TABLE remediation_action(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org uuid NOT NULL, finding_id uuid NOT NULL,
  action text NOT NULL CHECK(length(action) BETWEEN 3 AND 1000), owner uuid NOT NULL,
  due_at timestamptz NOT NULL, sla_due_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN','IN_PROGRESS','DONE','CANCELLED')),
  created_by uuid NOT NULL REFERENCES account, created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz, overdue_notified_at timestamptz,
  FOREIGN KEY(org,finding_id) REFERENCES finding(org,id), FOREIGN KEY(org,owner) REFERENCES membership(org,actor),
  CHECK(due_at>created_at AND due_at<=created_at+interval '366 days'),
  CHECK((status='DONE')=(completed_at IS NOT NULL)), UNIQUE(org,id));
CREATE INDEX remediation_open ON remediation_action(due_at) WHERE status IN ('OPEN','IN_PROGRESS') AND overdue_notified_at IS NULL;
CREATE TABLE remediation_event(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org uuid NOT NULL, action_id uuid NOT NULL,
  from_status text, to_status text NOT NULL, owner uuid, note text CHECK(length(note)<=500),
  actor uuid REFERENCES account, created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(org,action_id) REFERENCES remediation_action(org,id));
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['remediation_action','remediation_event'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
    EXECUTE format('CREATE POLICY tenant ON %I USING (org = nullif(current_setting(''aegis.org'',true),'''')::uuid) WITH CHECK (org = nullif(current_setting(''aegis.org'',true),'''')::uuid)',t);
  END LOOP;
END $$;
GRANT SELECT,INSERT,UPDATE ON remediation_action TO aegis_app;
GRANT SELECT,INSERT ON remediation_event TO aegis_app;
