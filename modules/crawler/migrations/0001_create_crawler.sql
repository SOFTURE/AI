-- The crawler's state: one row per source (its block streak and last success) and one row per source and URL (the
-- task: its status, counters, the stored snapshot and the parsed result). The snapshot bytes live in files.files.
-- Rollback: DROP TABLE crawler.tasks; DROP TABLE crawler.sources;
--   then DELETE FROM softure.migrations WHERE module = 'crawler' AND version = 1;
--   (snapshots in files.files are not touched; they expire on their own).
CREATE TABLE sources (
  name text PRIMARY KEY CHECK (name ~ '^[a-z][a-z0-9_-]{0,47}$'),
  -- Blocks in a row since the last fetched page; each one doubles the pause, up to the source's cap.
  consecutive_blocks integer NOT NULL DEFAULT 0 CHECK (consecutive_blocks >= 0),
  last_block_reason text CHECK (char_length(last_block_reason) <= 200),
  last_block_at timestamptz,
  paused_until timestamptz,
  last_success_at timestamptz,
  updated_at timestamptz NOT NULL
);

CREATE TABLE tasks (
  id uuid PRIMARY KEY,
  source text NOT NULL CHECK (source ~ '^[a-z][a-z0-9_-]{0,47}$'),
  url text NOT NULL CHECK (char_length(url) BETWEEN 1 AND 4096),
  -- What the app passed with the task (a campaign id, the search phrase); handed to the parser.
  meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL CHECK (status IN ('pending', 'done', 'unavailable', 'failed')),
  -- Failed fetches the task counted, and transient ones (timeouts, 5xx) that did not count as a failure.
  failures integer NOT NULL DEFAULT 0 CHECK (failures >= 0),
  transient_failures integer NOT NULL DEFAULT 0 CHECK (transient_failures >= 0),
  last_error text CHECK (char_length(last_error) <= 200),
  http_status integer,
  final_url text CHECK (char_length(final_url) <= 4096),
  content_sha256 text CHECK (content_sha256 ~ '^[0-9a-f]{64}$'),
  snapshot_file_id uuid,
  fetched_at timestamptz,
  result jsonb,
  parse_error text CHECK (char_length(parse_error) <= 200),
  parsed_at timestamptz,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL
);

-- One task per source and URL; md5 keeps a long URL inside a btree row.
CREATE UNIQUE INDEX tasks_source_url_key ON tasks (source, md5(url));
-- The hourly cap and reparse: a source's fetches by time.
CREATE INDEX tasks_source_fetched_idx ON tasks (source, fetched_at) WHERE fetched_at IS NOT NULL;
-- Snapshot dedupe: a source's page with the same content.
CREATE INDEX tasks_source_sha256_idx ON tasks (source, content_sha256) WHERE content_sha256 IS NOT NULL;
