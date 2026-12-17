-- Pacing per rate key: a queue's `rateLimit` with `perKey` paces every key on its own; the queue-wide limit is the key ''.
-- `rate_gates` holds a key's gap and is the row a claim locks; `rate_claims` logs the claims of a capped key, pruned to
-- its window, so the cap is a rolling one. The old pacing columns of `queue_state` go: their state is not carried over.
-- Rollback: DROP TABLE jobs.rate_claims; DROP TABLE jobs.rate_gates; ALTER TABLE jobs.jobs DROP COLUMN rate_key;
--   ALTER TABLE jobs.queue_state ADD COLUMN next_allowed_at timestamptz, ADD COLUMN window_started_at timestamptz,
--   ADD COLUMN window_count integer NOT NULL DEFAULT 0 CHECK (window_count >= 0); then
--   DELETE FROM softure.migrations WHERE module = 'jobs' AND version = 12;
ALTER TABLE jobs ADD COLUMN rate_key text NOT NULL DEFAULT '' CHECK (char_length(rate_key) <= 200);

CREATE TABLE rate_gates (
  queue text NOT NULL CHECK (queue ~ '^[a-z][a-z0-9_.-]{0,62}$'),
  rate_key text NOT NULL CHECK (char_length(rate_key) <= 200),
  -- `rateLimit.minGapMs`: the earliest moment the key's next job may be claimed.
  next_allowed_at timestamptz,
  updated_at timestamptz NOT NULL,
  PRIMARY KEY (queue, rate_key)
);

CREATE TABLE rate_claims (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  queue text NOT NULL,
  rate_key text NOT NULL,
  claimed_at timestamptz NOT NULL
);
CREATE INDEX rate_claims_key_claimed_at_idx ON rate_claims (queue, rate_key, claimed_at);

ALTER TABLE queue_state DROP COLUMN next_allowed_at, DROP COLUMN window_started_at, DROP COLUMN window_count;
