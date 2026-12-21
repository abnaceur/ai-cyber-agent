-- Installation-level dependency transitions and tenant-free operational aggregates.
CREATE TABLE health_event(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dependency text NOT NULL CHECK (dependency IN ('database','cache','storage','policy','runtime')),
  status text NOT NULL CHECK (status IN ('ready','unavailable')),
  previous text NOT NULL CHECK (previous IN ('ready','unavailable','unknown')),
  created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX health_event_recent ON health_event(created_at DESC);
GRANT SELECT,INSERT ON health_event TO aegis_app;

-- Returns counts only. Runs as the migration owner so metrics can aggregate across tenants without reading rows.
CREATE FUNCTION aegis_mission_states() RETURNS TABLE(state text, n bigint)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$ SELECT state, count(*) FROM mission GROUP BY state $$;
REVOKE ALL ON FUNCTION aegis_mission_states() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION aegis_mission_states() TO aegis_app;
