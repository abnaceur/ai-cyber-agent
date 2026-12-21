-- F-064 feeds and ingestion jobs; F-062 vulnerability revisions; F-069 threat inputs and finding context;
-- F-054 indicators and alert matches; F-063 framework controls and mappings; F-035 collections; F-065 chunks.
ALTER TABLE alert ADD CONSTRAINT alert_org_id UNIQUE(org,id);
ALTER TABLE knowledge_document ADD CONSTRAINT knowledge_document_org_id UNIQUE(org,id);

CREATE TABLE source_feed(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org uuid NOT NULL REFERENCES organization,
  kind text NOT NULL CHECK(kind IN ('osv','kev','epss','indicators','controls')),
  url text NOT NULL CHECK(url ~ '^https://[^/?#@[:space:]]+(/[^[:space:]]*)?$' AND length(url)<=500),
  license text NOT NULL CHECK(license IN ('original','public-domain','permitted-excerpt')),
  interval_hours int NOT NULL CHECK(interval_hours BETWEEN 1 AND 720), enabled boolean NOT NULL DEFAULT true,
  next_fetch_at timestamptz NOT NULL DEFAULT now(), created_by uuid NOT NULL REFERENCES account, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(org,id), UNIQUE(org,kind,url));
CREATE TABLE ingestion_job(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org uuid NOT NULL REFERENCES organization, feed_id uuid,
  kind text NOT NULL CHECK(kind IN ('osv','kev','epss','indicators','controls')), source_url text NOT NULL,
  license text NOT NULL, body bytea, sha256 text CHECK(sha256 ~ '^[0-9a-f]{64}$'),
  status text NOT NULL DEFAULT 'PENDING' CHECK(status IN ('FETCHING','PENDING','APPLIED','UNCHANGED','REJECTED')),
  reason text CHECK(length(reason)<=300), created_count int, revised_count int, unchanged_count int,
  requested_by uuid REFERENCES account, created_at timestamptz NOT NULL DEFAULT now(), finished_at timestamptz,
  FOREIGN KEY(org,feed_id) REFERENCES source_feed(org,id), CHECK(octet_length(body)<=5242880));
CREATE INDEX ingestion_pending ON ingestion_job(created_at) WHERE status IN ('FETCHING','PENDING');

CREATE TABLE vulnerability(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org uuid NOT NULL REFERENCES organization,
  identifier text NOT NULL CHECK(identifier ~ '^[A-Z][A-Z0-9]*-[A-Za-z0-9._:-]{2,60}$'), aliases text[] NOT NULL DEFAULT '{}',
  revision int NOT NULL DEFAULT 0, UNIQUE(org,identifier), UNIQUE(org,id));
CREATE INDEX vulnerability_aliases ON vulnerability USING gin(aliases);
CREATE TABLE vulnerability_revision(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org uuid NOT NULL, vulnerability_id uuid NOT NULL, revision int NOT NULL,
  summary text NOT NULL CHECK(length(summary)<=4000), cwe text[] NOT NULL DEFAULT '{}', cvss_vector text CHECK(length(cvss_vector)<=200),
  cvss_score numeric(3,1) CHECK(cvss_score BETWEEN 0 AND 10), affected jsonb NOT NULL DEFAULT '[]',
  published_at timestamptz, modified_at timestamptz NOT NULL, source_url text NOT NULL, license text NOT NULL,
  sha256 text NOT NULL CHECK(sha256 ~ '^[0-9a-f]{64}$'), job_id uuid, created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(org,vulnerability_id) REFERENCES vulnerability(org,id), UNIQUE(vulnerability_id,revision), UNIQUE(vulnerability_id,sha256));
CREATE TABLE threat_signal(
  org uuid NOT NULL REFERENCES organization, identifier text NOT NULL, kind text NOT NULL CHECK(kind IN ('kev','epss')),
  value numeric(6,5) NOT NULL CHECK(value BETWEEN 0 AND 1), observed_on date NOT NULL, source_url text NOT NULL, sha256 text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(org,identifier,kind));
CREATE TABLE finding_vulnerability(
  org uuid NOT NULL, finding_id uuid NOT NULL, vulnerability_id uuid NOT NULL, linked_by uuid NOT NULL REFERENCES account, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(org,finding_id,vulnerability_id), FOREIGN KEY(org,finding_id) REFERENCES finding(org,id), FOREIGN KEY(org,vulnerability_id) REFERENCES vulnerability(org,id));
CREATE TABLE finding_context(
  org uuid NOT NULL, finding_id uuid NOT NULL, criticality int NOT NULL CHECK(criticality BETWEEN 1 AND 5),
  exposure text NOT NULL CHECK(exposure IN ('internal','external')), recorded_by uuid NOT NULL REFERENCES account, updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(org,finding_id), FOREIGN KEY(org,finding_id) REFERENCES finding(org,id));

CREATE TABLE indicator(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org uuid NOT NULL REFERENCES organization,
  type text NOT NULL CHECK(type IN ('ipv4','ipv6','domain','url','sha256')), value text NOT NULL CHECK(length(value)<=500),
  confidence int NOT NULL CHECK(confidence BETWEEN 0 AND 100), description text CHECK(length(description)<=500),
  valid_from timestamptz NOT NULL, valid_until timestamptz NOT NULL, source_url text NOT NULL, source_version text NOT NULL CHECK(length(source_version)<=120),
  sha256 text NOT NULL, superseded boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(),
  CHECK(valid_until>valid_from), UNIQUE(org,id), UNIQUE(org,type,value,source_url,source_version));
CREATE INDEX indicator_match ON indicator(org,type,value) WHERE NOT superseded;
CREATE TABLE alert_observable(
  org uuid NOT NULL, alert_id uuid NOT NULL, type text NOT NULL, value text NOT NULL,
  PRIMARY KEY(org,alert_id,type,value), FOREIGN KEY(org,alert_id) REFERENCES alert(org,id));
CREATE TABLE alert_indicator_match(
  org uuid NOT NULL, alert_id uuid NOT NULL, indicator_id uuid NOT NULL, matched_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(org,alert_id,indicator_id), FOREIGN KEY(org,alert_id) REFERENCES alert(org,id), FOREIGN KEY(org,indicator_id) REFERENCES indicator(org,id));

CREATE TABLE framework_control(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org uuid NOT NULL REFERENCES organization,
  framework text NOT NULL CHECK(length(framework) BETWEEN 1 AND 120), version text NOT NULL CHECK(length(version) BETWEEN 1 AND 60),
  control_id text NOT NULL CHECK(length(control_id) BETWEEN 1 AND 60), title text NOT NULL CHECK(length(title)<=300),
  excerpt text CHECK(length(excerpt)<=2000), source_url text NOT NULL, license text NOT NULL CHECK(license IN ('original','public-domain','permitted-excerpt')),
  sha256 text NOT NULL, job_id uuid, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(org,id), UNIQUE(org,framework,version,control_id));
CREATE TABLE control_mapping(
  org uuid NOT NULL, control_id uuid NOT NULL, rule text NOT NULL CHECK(rule ~ '^[a-z][a-z-]*\.[A-Za-z]+$'),
  mapped_by uuid NOT NULL REFERENCES account, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(org,control_id,rule), FOREIGN KEY(org,control_id) REFERENCES framework_control(org,id));

CREATE TABLE knowledge_collection(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org uuid NOT NULL REFERENCES organization, name text NOT NULL CHECK(length(name) BETWEEN 1 AND 120),
  status text NOT NULL DEFAULT 'DRAFT' CHECK(status IN ('DRAFT','ACTIVE','RETIRED')), created_by uuid NOT NULL REFERENCES account,
  approved_by uuid REFERENCES account, created_at timestamptz NOT NULL DEFAULT now(),
  CHECK(approved_by IS NULL OR approved_by<>created_by), CHECK(status='DRAFT' OR approved_by IS NOT NULL), UNIQUE(org,id), UNIQUE(org,name));
CREATE TABLE collection_document(
  org uuid NOT NULL, collection_id uuid NOT NULL, document_id uuid NOT NULL, PRIMARY KEY(org,collection_id,document_id),
  FOREIGN KEY(org,collection_id) REFERENCES knowledge_collection(org,id), FOREIGN KEY(org,document_id) REFERENCES knowledge_document(org,id));
CREATE TABLE agent_collection(
  org uuid NOT NULL, agent_id uuid NOT NULL, collection_id uuid NOT NULL, assigned_by uuid NOT NULL REFERENCES account, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(org,agent_id,collection_id), FOREIGN KEY(org,agent_id) REFERENCES agent(org,id), FOREIGN KEY(org,collection_id) REFERENCES knowledge_collection(org,id));
CREATE TABLE knowledge_chunk(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org uuid NOT NULL, document_id uuid NOT NULL, position int NOT NULL, body text NOT NULL,
  search tsvector GENERATED ALWAYS AS (to_tsvector('english',body)) STORED,
  FOREIGN KEY(org,document_id) REFERENCES knowledge_document(org,id), UNIQUE(document_id,position));
CREATE INDEX knowledge_chunk_search ON knowledge_chunk USING gin(search);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['source_feed','ingestion_job','vulnerability','vulnerability_revision','threat_signal','finding_vulnerability','finding_context',
    'indicator','alert_observable','alert_indicator_match','framework_control','control_mapping','knowledge_collection','collection_document','agent_collection','knowledge_chunk'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
    EXECUTE format('CREATE POLICY tenant ON %I USING (org = nullif(current_setting(''aegis.org'',true),'''')::uuid) WITH CHECK (org = nullif(current_setting(''aegis.org'',true),'''')::uuid)',t);
    EXECUTE format('GRANT SELECT,INSERT,UPDATE ON %I TO aegis_app',t);
  END LOOP;
END $$;
GRANT DELETE ON collection_document,agent_collection,control_mapping,finding_vulnerability TO aegis_app;
-- Existing documents become retrievable: one chunk per ~1200 characters on paragraph boundaries is produced by the API;
-- here each existing document is indexed as a single chunk so retrieval works immediately after upgrade.
INSERT INTO knowledge_chunk(org,document_id,position,body) SELECT org,id,0,left(title||E'\n'||body,8000) FROM knowledge_document;
