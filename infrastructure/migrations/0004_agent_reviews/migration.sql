ALTER TABLE provider ADD UNIQUE(org,id);
ALTER TABLE agent ADD COLUMN provider_id uuid, ADD CONSTRAINT agent_intelligence FOREIGN KEY(org,provider_id) REFERENCES provider(org,id);
ALTER TABLE message ADD COLUMN evidence_id uuid, ADD CONSTRAINT cited_evidence FOREIGN KEY(org,evidence_id) REFERENCES evidence(org,id);
ALTER TABLE message ADD COLUMN interpretation boolean NOT NULL DEFAULT false;
