CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TABLE organization(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, stopped boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE account(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text UNIQUE NOT NULL, password_hash text NOT NULL);
CREATE TABLE membership(org uuid REFERENCES organization NOT NULL, actor uuid REFERENCES account NOT NULL, role text NOT NULL, PRIMARY KEY(org,actor));
CREATE TABLE session(token text PRIMARY KEY, org uuid NOT NULL, actor uuid NOT NULL, expires timestamptz NOT NULL, FOREIGN KEY(org,actor) REFERENCES membership);
CREATE INDEX session_expiration ON session(expires);
CREATE TABLE installation(id boolean PRIMARY KEY DEFAULT true CHECK(id), stopped boolean NOT NULL DEFAULT false);
INSERT INTO installation DEFAULT VALUES;
CREATE TABLE agent(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org uuid NOT NULL REFERENCES organization, name text NOT NULL, role text NOT NULL, version int NOT NULL DEFAULT 1, enabled boolean NOT NULL DEFAULT true, created_at timestamptz DEFAULT now() NOT NULL, UNIQUE(org,id));
CREATE TABLE agent_version(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),org uuid NOT NULL,agent_id uuid NOT NULL,version int NOT NULL,record jsonb NOT NULL,actor uuid REFERENCES account, created_at timestamptz DEFAULT now() NOT NULL,FOREIGN KEY(org,agent_id) REFERENCES agent(org,id),UNIQUE(agent_id,version));
CREATE TABLE asset(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),org uuid NOT NULL REFERENCES organization,name text NOT NULL,kind text NOT NULL,created_at timestamptz DEFAULT now() NOT NULL,UNIQUE(org,id));
CREATE TABLE snapshot(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),org uuid NOT NULL,asset_id uuid NOT NULL,body text NOT NULL,sha256 text NOT NULL,created_at timestamptz DEFAULT now() NOT NULL,FOREIGN KEY(org,asset_id) REFERENCES asset(org,id),UNIQUE(org,asset_id,id),CHECK(encode(digest(body,'sha256'),'hex')=sha256));
CREATE TABLE engagement(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),org uuid NOT NULL,asset_id uuid NOT NULL,snapshot_id uuid NOT NULL,issuer uuid NOT NULL REFERENCES account,reference text NOT NULL,expires timestamptz NOT NULL,revoked boolean DEFAULT false NOT NULL,created_at timestamptz DEFAULT now() NOT NULL,FOREIGN KEY(org,asset_id,snapshot_id) REFERENCES snapshot(org,asset_id,id),UNIQUE(org,asset_id,snapshot_id,id));
CREATE TABLE mission(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),org uuid NOT NULL,title text NOT NULL,objective text NOT NULL,asset_id uuid NOT NULL,snapshot_id uuid NOT NULL,engagement_id uuid NOT NULL,agent_id uuid NOT NULL,created_by uuid REFERENCES account NOT NULL,approved_by uuid REFERENCES account,state text NOT NULL DEFAULT 'AWAITING_APPROVAL',attempt int DEFAULT 0 NOT NULL,lease uuid,lease_until timestamptz,error text,created_at timestamptz DEFAULT now() NOT NULL,finished_at timestamptz,FOREIGN KEY(org,asset_id,snapshot_id,engagement_id) REFERENCES engagement(org,asset_id,snapshot_id,id),FOREIGN KEY(org,agent_id) REFERENCES agent(org,id),UNIQUE(org,id),UNIQUE(org,id,asset_id,snapshot_id));
CREATE INDEX mission_queue ON mission(org,state,created_at);
CREATE TABLE evidence(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),org uuid NOT NULL,mission_id uuid NOT NULL,asset_id uuid NOT NULL,snapshot_id uuid NOT NULL,source text NOT NULL,classification text NOT NULL DEFAULT 'internal',created_at timestamptz DEFAULT now() NOT NULL,FOREIGN KEY(org,mission_id,asset_id,snapshot_id) REFERENCES mission(org,id,asset_id,snapshot_id),UNIQUE(org,id),UNIQUE(mission_id));
CREATE TABLE observation(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),org uuid NOT NULL,evidence_id uuid NOT NULL,rule text NOT NULL,field text NOT NULL,passed boolean NOT NULL,expected boolean NOT NULL,actual boolean NOT NULL,FOREIGN KEY(org,evidence_id) REFERENCES evidence(org,id),UNIQUE(evidence_id,rule),UNIQUE(org,id));
CREATE TABLE finding(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),org uuid NOT NULL,asset_id uuid NOT NULL,rule text NOT NULL,title text NOT NULL,severity text NOT NULL,confidence text NOT NULL,guidance text NOT NULL,state text NOT NULL DEFAULT 'PENDING_REVIEW',observation_id uuid NOT NULL,reviewer uuid REFERENCES account,created_at timestamptz NOT NULL DEFAULT now(),FOREIGN KEY(org,asset_id) REFERENCES asset(org,id),FOREIGN KEY(org,observation_id) REFERENCES observation(org,id),UNIQUE(org,asset_id,rule),UNIQUE(org,id));
CREATE TABLE finding_history(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),org uuid NOT NULL,finding_id uuid NOT NULL,observation_id uuid NOT NULL,state text NOT NULL,actor uuid REFERENCES account,created_at timestamptz NOT NULL DEFAULT now(),FOREIGN KEY(org,finding_id) REFERENCES finding(org,id),FOREIGN KEY(org,observation_id) REFERENCES observation(org,id));
CREATE TABLE report(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),org uuid NOT NULL,mission_id uuid NOT NULL,version int NOT NULL,document jsonb NOT NULL,published boolean NOT NULL DEFAULT false,created_at timestamptz DEFAULT now() NOT NULL,FOREIGN KEY(org,mission_id) REFERENCES mission(org,id),UNIQUE(mission_id,version));
CREATE TABLE provider(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),org uuid NOT NULL REFERENCES organization,name text NOT NULL,kind text NOT NULL,endpoint_key text NOT NULL,model text NOT NULL,enabled boolean NOT NULL DEFAULT true,status text NOT NULL DEFAULT 'UNTESTED',latency_ms int,tested_at timestamptz,UNIQUE(org,name));
CREATE TABLE message(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),org uuid NOT NULL,mission_id uuid NOT NULL,actor uuid REFERENCES account,agent_id uuid,body text NOT NULL,created_at timestamptz DEFAULT now() NOT NULL,FOREIGN KEY(org,mission_id) REFERENCES mission(org,id),FOREIGN KEY(org,agent_id) REFERENCES agent(org,id));
CREATE TABLE audit_event(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),seq bigint GENERATED ALWAYS AS IDENTITY,org uuid NOT NULL REFERENCES organization,actor uuid REFERENCES account,action text NOT NULL,subject text NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),previous text NOT NULL,hash text NOT NULL);
CREATE INDEX audit_sequence ON audit_event(org,seq DESC);
GRANT SELECT,INSERT,UPDATE ON organization,account,membership,session,installation TO aegis_app;
GRANT DELETE ON session TO aegis_app;
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['agent','agent_version','asset','snapshot','engagement','mission','evidence','observation','finding','finding_history','report','provider','message','audit_event'] LOOP
 EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
 EXECUTE format('CREATE POLICY tenant ON %I USING (org = nullif(current_setting(''aegis.org'',true),'''')::uuid) WITH CHECK (org = nullif(current_setting(''aegis.org'',true),'''')::uuid)',t);
 EXECUTE format('GRANT SELECT,INSERT ON %I TO aegis_app',t);
 END LOOP;
END $$;
GRANT UPDATE ON agent,engagement,mission,finding,report,provider TO aegis_app;
GRANT DELETE ON provider TO aegis_app;
