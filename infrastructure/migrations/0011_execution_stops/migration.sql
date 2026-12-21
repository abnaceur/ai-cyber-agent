ALTER TABLE worker ADD COLUMN suspended boolean NOT NULL DEFAULT false;
ALTER TABLE mission ADD COLUMN suspended boolean NOT NULL DEFAULT false,
  ADD COLUMN stop_generation bigint NOT NULL DEFAULT 0;
ALTER TABLE organization ADD COLUMN stop_generation bigint NOT NULL DEFAULT 0;

CREATE TABLE execution_control_event (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org uuid NOT NULL REFERENCES organization(id),
  actor uuid NOT NULL REFERENCES account(id),
  scope text NOT NULL CHECK (scope IN ('system','organization','mission','worker')),
  target_id uuid,
  target_name text NOT NULL,
  stopped boolean NOT NULL,
  impact jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((scope IN ('mission','worker')) = (target_id IS NOT NULL))
);
CREATE INDEX execution_control_history ON execution_control_event(org,created_at DESC,id);
ALTER TABLE execution_control_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE execution_control_event FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant ON execution_control_event USING(org=nullif(current_setting('aegis.org',true),'')::uuid);
GRANT SELECT,INSERT ON execution_control_event TO aegis_app;
