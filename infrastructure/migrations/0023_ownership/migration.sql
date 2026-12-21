-- F-037: ownership evidence bound to an exact asset revision, with an independently reviewed validity period.
CREATE TABLE ownership_verification(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org uuid NOT NULL REFERENCES organization,
  asset_id uuid NOT NULL, snapshot_id uuid NOT NULL,
  method text NOT NULL CHECK(method IN ('dns-txt','document')),
  subject text NOT NULL CHECK(length(subject) BETWEEN 3 AND 253),
  token text NOT NULL CHECK(token ~ '^[A-Za-z0-9_-]{32,64}$'),
  document text CHECK(octet_length(document)<=16384), document_sha256 text,
  check_result jsonb CHECK(pg_column_size(check_result)<=4096), checked_at timestamptz,
  status text NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','CHECKED','APPROVED','REJECTED','REVOKED')),
  requested_by uuid NOT NULL REFERENCES account, reviewed_by uuid REFERENCES account, review_reason text CHECK(length(review_reason)<=500),
  valid_from timestamptz, valid_until timestamptz, revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(org,asset_id,snapshot_id) REFERENCES snapshot(org,asset_id,id),
  CHECK(reviewed_by IS NULL OR reviewed_by<>requested_by),
  CHECK(method<>'document' OR (document IS NOT NULL AND document_sha256 IS NOT NULL)),
  CHECK(status<>'APPROVED' OR (reviewed_by IS NOT NULL AND valid_from IS NOT NULL AND valid_until>valid_from
    AND valid_until<=valid_from+CASE method WHEN 'dns-txt' THEN interval '90 days' ELSE interval '365 days' END)),
  CHECK(status<>'APPROVED' OR method<>'dns-txt' OR (check_result->>'matched')='true'));
CREATE INDEX ownership_current ON ownership_verification(snapshot_id) WHERE status='APPROVED';
ALTER TABLE ownership_verification ENABLE ROW LEVEL SECURITY;
ALTER TABLE ownership_verification FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant ON ownership_verification USING (org = nullif(current_setting('aegis.org',true),'')::uuid) WITH CHECK (org = nullif(current_setting('aegis.org',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE ON ownership_verification TO aegis_app;
