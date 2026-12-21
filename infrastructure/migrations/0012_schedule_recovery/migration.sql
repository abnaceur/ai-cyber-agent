ALTER TABLE schedule
  ADD COLUMN missed_intervals bigint NOT NULL DEFAULT 0 CHECK(missed_intervals>=0),
  ADD COLUMN disabled_reason text;
ALTER TABLE installation ADD COLUMN stop_generation bigint NOT NULL DEFAULT 0;
