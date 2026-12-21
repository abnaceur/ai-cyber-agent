ALTER TABLE worker
  ADD COLUMN location text NOT NULL DEFAULT 'unspecified'
    CHECK (location IN ('local','remote','unspecified')),
  ADD COLUMN inventory jsonb;
