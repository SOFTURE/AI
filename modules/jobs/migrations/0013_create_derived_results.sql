-- Derived results: a persisted second level for a keyed result cache (`@softure-ai/jobs/results`). One row per part of
-- one state, addressed by owner, build fingerprint and state key; the value is `v8.serialize` + raw deflate. The rows
-- are derived data any process can compute again: leave them out of backups (deploy.json `excludeTableData`).
-- `result_readers` marks who read results on which day, so a job can warm the owners seen lately.
-- Rollback: DROP TABLE jobs.derived_results; DROP TABLE jobs.result_readers; then
--   DELETE FROM softure.migrations WHERE module = 'jobs' AND version = 13;
CREATE TABLE derived_results (
  owner_id text NOT NULL CHECK (char_length(owner_id) <= 200),
  build text NOT NULL CHECK (char_length(build) BETWEEN 1 AND 300),
  state text NOT NULL CHECK (char_length(state) BETWEEN 1 AND 500),
  part text NOT NULL CHECK (char_length(part) BETWEEN 1 AND 200),
  -- The calendar day a day-bound state belongs to; only for pruning, the state key already tells days apart.
  day date,
  value bytea NOT NULL,
  written_at timestamptz NOT NULL,
  PRIMARY KEY (owner_id, build, state, part)
);
CREATE INDEX derived_results_written_at_idx ON derived_results (written_at);
CREATE INDEX derived_results_day_idx ON derived_results (day) WHERE day IS NOT NULL;

CREATE TABLE result_readers (
  owner_id text NOT NULL CHECK (char_length(owner_id) BETWEEN 1 AND 200),
  reader text NOT NULL CHECK (reader ~ '^[a-z][a-z0-9_.:-]{0,62}$'),
  last_read_on date NOT NULL,
  PRIMARY KEY (owner_id, reader)
);
CREATE INDEX result_readers_last_read_on_idx ON result_readers (last_read_on);
