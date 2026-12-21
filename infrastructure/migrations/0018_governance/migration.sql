-- Agent lifecycle, capabilities and data policy; grant windows; asset classification; evidence retention and legal holds.

-- F-024 Agent lifecycle. enabled is derived from lifecycle so existing policy facts keep their meaning.
ALTER TABLE agent
  ADD COLUMN lifecycle text NOT NULL DEFAULT 'ACTIVE' CHECK (lifecycle IN ('ACTIVE','PAUSED','MAINTENANCE','RETIRED')),
  ADD COLUMN capabilities text[] NOT NULL DEFAULT ARRAY['snapshot.review','evidence.review'],
  ADD COLUMN data_policy text NOT NULL DEFAULT 'local-only' CHECK (data_policy IN ('local-only','cloud-permitted')),
  ADD COLUMN fallback_provider_id uuid,
  ADD CONSTRAINT agent_fallback FOREIGN KEY(org,fallback_provider_id) REFERENCES provider(org,id),
  ADD CONSTRAINT agent_capability_values CHECK (capabilities <@ ARRAY['snapshot.review','evidence.review']),
  ADD CONSTRAINT agent_distinct_fallback CHECK (fallback_provider_id IS NULL OR fallback_provider_id IS DISTINCT FROM provider_id);
UPDATE agent SET lifecycle=CASE WHEN enabled THEN 'ACTIVE' ELSE 'PAUSED' END;

CREATE TABLE agent_lifecycle_event(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org uuid NOT NULL, agent_id uuid NOT NULL,
  from_state text NOT NULL, to_state text NOT NULL, reason text NOT NULL, actor uuid REFERENCES account,
  created_at timestamptz NOT NULL DEFAULT now(), FOREIGN KEY(org,agent_id) REFERENCES agent(org,id));

CREATE FUNCTION agent_lifecycle_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.lifecycle IS DISTINCT FROM OLD.lifecycle AND NOT (
     (OLD.lifecycle='ACTIVE' AND NEW.lifecycle IN ('PAUSED','MAINTENANCE','RETIRED')) OR
     (OLD.lifecycle IN ('PAUSED','MAINTENANCE') AND NEW.lifecycle IN ('ACTIVE','RETIRED'))) THEN
    RAISE EXCEPTION 'Invalid agent lifecycle transition % to %',OLD.lifecycle,NEW.lifecycle USING ERRCODE='check_violation';
  END IF;
  IF OLD.lifecycle='RETIRED' AND ROW(NEW.name,NEW.role,NEW.provider_id,NEW.capabilities,NEW.data_policy,NEW.fallback_provider_id)
     IS DISTINCT FROM ROW(OLD.name,OLD.role,OLD.provider_id,OLD.capabilities,OLD.data_policy,OLD.fallback_provider_id) THEN
    RAISE EXCEPTION 'A retired agent cannot be reconfigured' USING ERRCODE='check_violation';
  END IF;
  NEW.enabled := NEW.lifecycle='ACTIVE';
  RETURN NEW;
END $$;
CREATE TRIGGER agent_lifecycle BEFORE UPDATE ON agent FOR EACH ROW EXECUTE FUNCTION agent_lifecycle_guard();

-- F-038 Grants authorize a bounded window.
ALTER TABLE engagement ADD COLUMN starts_at timestamptz;
UPDATE engagement SET starts_at=LEAST(created_at, expires - interval '1 second');
ALTER TABLE engagement ALTER COLUMN starts_at SET DEFAULT now(), ALTER COLUMN starts_at SET NOT NULL,
  ADD CONSTRAINT engagement_window CHECK (starts_at < expires);

-- F-098 Asset classification drives where derived data may be processed.
ALTER TABLE asset ADD COLUMN classification text NOT NULL DEFAULT 'internal' CHECK (classification IN ('internal','confidential','restricted'));

-- F-098 / F-067 Retention and legal holds.
ALTER TABLE organization ADD COLUMN evidence_retention_days int CHECK (evidence_retention_days BETWEEN 1 AND 3650);
ALTER TABLE evidence
  ADD COLUMN legal_hold boolean NOT NULL DEFAULT false,
  ADD COLUMN hold_reason text, ADD COLUMN held_by uuid REFERENCES account, ADD COLUMN held_at timestamptz,
  ADD COLUMN purged_at timestamptz,
  ADD CONSTRAINT evidence_hold_attributed CHECK (NOT legal_hold OR (held_by IS NOT NULL AND length(btrim(hold_reason)) BETWEEN 3 AND 500)),
  ADD CONSTRAINT evidence_hold_not_purged CHECK (NOT (legal_hold AND purged_at IS NOT NULL));
ALTER TABLE snapshot ADD COLUMN redacted_at timestamptz;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['agent_lifecycle_event'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
    EXECUTE format('CREATE POLICY tenant ON %I USING (org = nullif(current_setting(''aegis.org'',true),'''')::uuid) WITH CHECK (org = nullif(current_setting(''aegis.org'',true),'''')::uuid)',t);
    EXECUTE format('GRANT SELECT,INSERT ON %I TO aegis_app',t);
  END LOOP;
END $$;
GRANT UPDATE ON evidence TO aegis_app;
GRANT UPDATE(body,redacted_at) ON snapshot TO aegis_app;
GRANT DELETE ON evidence_artifact TO aegis_app;
