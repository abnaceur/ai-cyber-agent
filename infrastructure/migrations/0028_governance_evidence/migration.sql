-- F-068: explicit duplicate linking. A duplicate points at a canonical finding in the same organization.
ALTER TABLE finding ADD COLUMN duplicate_of uuid, ADD COLUMN duplicate_reason text CHECK(length(duplicate_reason) BETWEEN 3 AND 500),
  ADD CONSTRAINT finding_duplicate FOREIGN KEY(org,duplicate_of) REFERENCES finding(org,id),
  ADD CONSTRAINT finding_not_self_duplicate CHECK(duplicate_of IS NULL OR duplicate_of<>id),
  ADD CONSTRAINT finding_duplicate_state CHECK((state='DUPLICATE')=(duplicate_of IS NOT NULL));

-- F-055: append-only chain of custody for each evidence record.
CREATE TABLE evidence_custody(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), seq bigint GENERATED ALWAYS AS IDENTITY, org uuid NOT NULL, evidence_id uuid NOT NULL,
  event text NOT NULL CHECK(event IN ('COLLECTED','ACCESSED','INTEGRITY_VERIFIED','INTEGRITY_FAILED','HOLD_PLACED','HOLD_RELEASED','EXPORTED','PURGED')),
  actor uuid REFERENCES account, sha256 text CHECK(sha256 ~ '^[0-9a-f]{64}$'), detail text CHECK(length(detail)<=500),
  created_at timestamptz NOT NULL DEFAULT now(), FOREIGN KEY(org,evidence_id) REFERENCES evidence(org,id));
CREATE INDEX evidence_custody_record ON evidence_custody(org,evidence_id,seq);
CREATE FUNCTION evidence_custody_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Chain of custody records are append-only'; END $$;
CREATE TRIGGER evidence_custody_immutable BEFORE UPDATE OR DELETE ON evidence_custody FOR EACH ROW EXECUTE FUNCTION evidence_custody_append_only();
-- Earlier history comes from the audit trail; collection time comes from the evidence record itself.
INSERT INTO evidence_custody(org,evidence_id,event,actor,created_at)
  SELECT e.org,e.id,'COLLECTED',NULL,e.created_at FROM evidence e;
INSERT INTO evidence_custody(org,evidence_id,event,actor,detail,created_at)
  SELECT a.org,e.id,CASE a.action WHEN 'evidence.accessed' THEN 'ACCESSED' WHEN 'evidence.hold.placed' THEN 'HOLD_PLACED' WHEN 'evidence.hold.released' THEN 'HOLD_RELEASED' ELSE 'PURGED' END,
    a.actor,'Recorded in the audit trail before custody tracking',a.created_at
  FROM audit_event a JOIN evidence e ON e.org=a.org AND e.id::text=a.subject
  WHERE a.action IN ('evidence.accessed','evidence.hold.placed','evidence.hold.released','evidence.purged') ORDER BY a.seq;

-- F-073: time-bounded exceptions for a framework control on one asset, approved by a different member.
CREATE TABLE compliance_exception(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org uuid NOT NULL, control_id uuid NOT NULL, asset_id uuid NOT NULL,
  reason text NOT NULL CHECK(length(reason) BETWEEN 10 AND 1000), status text NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','APPROVED','REJECTED','REVOKED')),
  requested_by uuid NOT NULL, decided_by uuid, decided_at timestamptz, expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(org,id), FOREIGN KEY(org,control_id) REFERENCES framework_control(org,id), FOREIGN KEY(org,asset_id) REFERENCES asset(org,id),
  FOREIGN KEY(org,requested_by) REFERENCES membership(org,actor), FOREIGN KEY(org,decided_by) REFERENCES membership(org,actor),
  CHECK(decided_by IS NULL OR decided_by<>requested_by), CHECK(expires_at>created_at AND expires_at<=created_at+interval '366 days'),
  CHECK((status='PENDING')=(decided_by IS NULL)));
CREATE UNIQUE INDEX compliance_exception_open ON compliance_exception(org,control_id,asset_id) WHERE status IN ('PENDING','APPROVED');

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['evidence_custody','compliance_exception'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
    EXECUTE format('CREATE POLICY tenant ON %I USING (org = nullif(current_setting(''aegis.org'',true),'''')::uuid) WITH CHECK (org = nullif(current_setting(''aegis.org'',true),'''')::uuid)',t);
  END LOOP;
END $$;
GRANT SELECT,INSERT ON evidence_custody TO aegis_app;
GRANT SELECT,INSERT,UPDATE ON compliance_exception TO aegis_app;
