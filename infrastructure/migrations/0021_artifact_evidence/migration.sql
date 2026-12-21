-- Artifact reviews record the adapter's bounded, redacted derivation details alongside the evidence.
ALTER TABLE evidence ADD COLUMN derivation jsonb,
 ADD CONSTRAINT evidence_derivation_bounded CHECK(derivation IS NULL OR octet_length(derivation::text)<=32768);
