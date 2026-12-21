CREATE TABLE worker_pairing (
  org uuid NOT NULL,
  fingerprint text NOT NULL,
  worker_id uuid NOT NULL,
  purpose text NOT NULL CHECK (purpose IN ('enroll','rotate')),
  approved_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org,fingerprint),
  FOREIGN KEY (org,worker_id) REFERENCES worker(org,id)
);
ALTER TABLE worker_pairing ENABLE ROW LEVEL SECURITY;
ALTER TABLE worker_pairing FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant ON worker_pairing USING (org=nullif(current_setting('aegis.org',true),'')::uuid);
GRANT SELECT, INSERT ON worker_pairing TO aegis_app;
