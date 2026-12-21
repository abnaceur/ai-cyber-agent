ALTER TABLE engagement ADD COLUMN authority text NOT NULL DEFAULT 'legacy-unverified';
-- Older scope records require fresh customer authorization before new execution.
ALTER TABLE snapshot ADD COLUMN laboratory boolean NOT NULL DEFAULT false;
UPDATE snapshot s SET laboratory=true FROM asset a WHERE a.id=s.asset_id AND (
 (a.kind='container' AND s.body::jsonb IN ('{"privileged":true,"readOnlyRoot":false,"runAsNonRoot":true}'::jsonb,'{"privileged":false,"readOnlyRoot":true,"runAsNonRoot":true}'::jsonb)) OR
 (a.kind='identity' AND s.body::jsonb='{"mfaRequired":true,"sharedAccounts":false}'::jsonb) OR
 (a.kind='storage' AND s.body::jsonb='{"publicRead":true,"encrypted":true,"versioning":true}'::jsonb) OR
 (a.kind='database' AND s.body::jsonb='{"tlsRequired":true,"auditLogging":false}'::jsonb)
);
UPDATE engagement g SET authority='published-laboratory-fixture' FROM snapshot s WHERE s.id=g.snapshot_id AND s.laboratory;
