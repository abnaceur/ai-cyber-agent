-- F-028 mission terms: a completion deadline inside the grant and declared deliverables from a fixed set.
ALTER TABLE mission ADD COLUMN expires_at timestamptz,
 ADD COLUMN deliverables text[] NOT NULL DEFAULT ARRAY['evidence','findings']::text[];
UPDATE mission m SET expires_at=GREATEST(g.expires,m.created_at+interval '1 second') FROM engagement g WHERE g.id=m.engagement_id;
ALTER TABLE mission ALTER COLUMN expires_at SET NOT NULL,
 ADD CONSTRAINT mission_deadline CHECK(expires_at>created_at),
 ADD CONSTRAINT mission_deliverables CHECK(cardinality(deliverables) BETWEEN 1 AND 5
  AND deliverables <@ ARRAY['evidence','findings','technical-report','executive-report','compliance-report']::text[]
  AND deliverables @> ARRAY['evidence','findings']::text[]);
CREATE INDEX mission_expiring ON mission(org,expires_at) WHERE state IN ('AWAITING_APPROVAL','QUEUED');
-- Missions created by any path, including schedules, default their deadline to the grant expiry.
CREATE FUNCTION mission_default_deadline() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.expires_at IS NULL THEN
  SELECT g.expires INTO NEW.expires_at FROM engagement g WHERE g.id=NEW.engagement_id;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER mission_default_deadline BEFORE INSERT ON mission FOR EACH ROW EXECUTE FUNCTION mission_default_deadline();
