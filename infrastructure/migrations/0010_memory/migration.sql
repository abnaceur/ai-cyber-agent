CREATE TABLE agent_memory (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org uuid NOT NULL,
  agent_id uuid NOT NULL,
  mission_id uuid,
  category text NOT NULL CHECK(category IN ('WORKING','MISSION','PROFESSIONAL','LONG_TERM')),
  evidence_id uuid,
  expires_at timestamptz NOT NULL,
  revision integer NOT NULL DEFAULT 1,
  UNIQUE(org,id),
  FOREIGN KEY(org,agent_id) REFERENCES agent(org,id),
  FOREIGN KEY(org,mission_id) REFERENCES mission(org,id),
  FOREIGN KEY(org,evidence_id) REFERENCES evidence(org,id),
  CHECK((category='PROFESSIONAL')=(mission_id IS NULL)),
  CHECK(category<>'LONG_TERM' OR evidence_id IS NOT NULL)
);
CREATE TABLE memory_revision (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org uuid NOT NULL,
  memory_id uuid NOT NULL,
  revision integer NOT NULL,
  content text NOT NULL,
  author uuid NOT NULL,
  reviewer uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(org,memory_id) REFERENCES agent_memory(org,id) ON DELETE CASCADE,
  FOREIGN KEY(org,author) REFERENCES membership(org,actor),
  FOREIGN KEY(org,reviewer) REFERENCES membership(org,actor),
  UNIQUE(org,memory_id,revision),
  CHECK(char_length(content) BETWEEN 1 AND 2000)
);
CREATE INDEX memory_expiry ON agent_memory(org,expires_at);
CREATE INDEX memory_agent ON agent_memory(org,agent_id);
ALTER TABLE agent_memory ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent_memory FORCE ROW LEVEL SECURITY;
ALTER TABLE memory_revision ENABLE ROW LEVEL SECURITY;
ALTER TABLE memory_revision FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant ON agent_memory USING(org=nullif(current_setting('aegis.org',true),'')::uuid);
CREATE POLICY tenant ON memory_revision USING(org=nullif(current_setting('aegis.org',true),'')::uuid);
GRANT SELECT,INSERT,DELETE ON agent_memory TO aegis_app;
GRANT UPDATE(revision) ON agent_memory TO aegis_app;
GRANT SELECT,INSERT ON memory_revision TO aegis_app;
GRANT UPDATE(reviewer) ON memory_revision TO aegis_app;
