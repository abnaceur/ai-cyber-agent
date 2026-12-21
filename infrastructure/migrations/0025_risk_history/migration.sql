-- F-070: owners from the organization, immutable treatment history and one review-due notice per acceptance period.
ALTER TABLE risk ADD CONSTRAINT risk_org_id UNIQUE(org,id);
ALTER TABLE risk ADD CONSTRAINT risk_owner_member FOREIGN KEY(org,owner) REFERENCES membership(org,actor);
ALTER TABLE risk ADD COLUMN review_notified_at timestamptz;
ALTER TABLE risk ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
CREATE TABLE risk_event(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org uuid NOT NULL, risk_id uuid NOT NULL,
  impact int NOT NULL, likelihood int NOT NULL, treatment text NOT NULL, accept_until timestamptz,
  owner uuid NOT NULL, reason text CHECK(length(reason)<=500), actor uuid REFERENCES account,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(org,risk_id) REFERENCES risk(org,id));
CREATE INDEX risk_event_risk ON risk_event(risk_id,created_at);
INSERT INTO risk_event(org,risk_id,impact,likelihood,treatment,accept_until,owner,reason,actor,created_at)
  SELECT org,id,impact,likelihood,treatment,accept_until,owner,'Recorded before history was kept',owner,created_at FROM risk;
ALTER TABLE risk_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE risk_event FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant ON risk_event USING (org = nullif(current_setting('aegis.org',true),'')::uuid) WITH CHECK (org = nullif(current_setting('aegis.org',true),'')::uuid);
GRANT SELECT,INSERT ON risk_event TO aegis_app;
