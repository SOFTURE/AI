-- Observations from many sources grouped into entities, the ledger of every attach, merge, split and decision, the
-- pairs found to be different, the review queue and the keys marked as shared platforms.
-- Rollback: DROP TABLE entity_resolution.platform_keys, entity_resolution.review_items,
--   entity_resolution.rejected_pairs, entity_resolution.match_log, entity_resolution.observation_tokens,
--   entity_resolution.observation_keys, entity_resolution.observations, entity_resolution.entities; then
--   DELETE FROM softure.migrations WHERE module = 'entity-resolution' AND version = 1;
CREATE TABLE entities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Creation order, also between rows created in the same instant: the older entity survives a merge.
  seq bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  -- The first name an observation gave it; null while none did.
  name text CHECK (char_length(name) BETWEEN 1 AND 500),
  status text NOT NULL CHECK (status IN ('active', 'merged')),
  merged_into uuid REFERENCES entities (id),
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  CHECK ((status = 'merged') = (merged_into IS NOT NULL)),
  CHECK (merged_into <> id)
);

CREATE INDEX entities_active_seq_idx ON entities (seq) WHERE status = 'active';

CREATE TABLE observations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Arrival order: a resplit keeps the first observation in the entity.
  seq bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  source text NOT NULL CHECK (char_length(source) BETWEEN 1 AND 100),
  external_id text NOT NULL CHECK (char_length(external_id) BETWEEN 1 AND 500),
  entity_id uuid NOT NULL REFERENCES entities (id),
  name text CHECK (char_length(name) BETWEEN 1 AND 500),
  -- After normaliseAddress.
  address text CHECK (char_length(address) BETWEEN 1 AND 500),
  lat double precision CHECK (lat BETWEEN -90 AND 90),
  lng double precision CHECK (lng BETWEEN -180 AND 180),
  -- The observation as the source gave it.
  payload jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(payload) = 'object'),
  observed_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  UNIQUE (source, external_id),
  CHECK ((lat IS NULL) = (lng IS NULL))
);

CREATE INDEX observations_entity_id_idx ON observations (entity_id);

-- Normalised keys (domain, phone, email, social, tax_id, the app's own types).
CREATE TABLE observation_keys (
  observation_id uuid NOT NULL REFERENCES observations (id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type ~ '^[a-z][a-z0-9]*(_[a-z0-9]+)*$'),
  value text NOT NULL CHECK (char_length(value) BETWEEN 1 AND 300),
  PRIMARY KEY (observation_id, type, value)
);

CREATE INDEX observation_keys_type_value_idx ON observation_keys (type, value);

-- Name words of three or more letters, the blocking tokens candidates are found by.
CREATE TABLE observation_tokens (
  observation_id uuid NOT NULL REFERENCES observations (id) ON DELETE CASCADE,
  token text NOT NULL CHECK (char_length(token) BETWEEN 3 AND 100),
  PRIMARY KEY (observation_id, token)
);

CREATE INDEX observation_tokens_token_idx ON observation_tokens (token);

CREATE TABLE match_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  action text NOT NULL CHECK (action IN ('attach', 'merge', 'split', 'undo', 'reject', 'review', 'recheck')),
  method text NOT NULL CHECK (method IN ('hard_key', 'rule', 'ai', 'human', 'split')),
  entity_id uuid NOT NULL REFERENCES entities (id),
  other_entity_id uuid REFERENCES entities (id),
  observation_id uuid REFERENCES observations (id) ON DELETE SET NULL,
  score real CHECK (score BETWEEN 0 AND 1),
  reason text CHECK (char_length(reason) <= 2000),
  -- What an undo needs: the observations a merge moved.
  details jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(details) = 'object'),
  actor text CHECK (char_length(actor) BETWEEN 1 AND 200),
  created_at timestamptz NOT NULL,
  undone_at timestamptz,
  undone_by uuid REFERENCES match_log (id)
);

CREATE INDEX match_log_created_at_idx ON match_log (created_at DESC);
CREATE INDEX match_log_entity_id_idx ON match_log (entity_id);

-- Pairs found to be different; never proposed again unless re-checked. The smaller id first.
CREATE TABLE rejected_pairs (
  entity_a uuid NOT NULL REFERENCES entities (id),
  entity_b uuid NOT NULL REFERENCES entities (id),
  method text NOT NULL CHECK (method IN ('hard_key', 'rule', 'ai', 'human', 'split')),
  reason text CHECK (char_length(reason) <= 2000),
  created_at timestamptz NOT NULL,
  PRIMARY KEY (entity_a, entity_b),
  CHECK (entity_a < entity_b)
);

CREATE INDEX rejected_pairs_entity_b_idx ON rejected_pairs (entity_b);

CREATE TABLE review_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_a uuid NOT NULL REFERENCES entities (id),
  entity_b uuid NOT NULL REFERENCES entities (id),
  score real NOT NULL CHECK (score BETWEEN 0 AND 1),
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 2000),
  status text NOT NULL CHECK (status IN ('open', 'accepted', 'rejected', 'stale')),
  created_at timestamptz NOT NULL,
  decided_at timestamptz,
  decided_by text CHECK (char_length(decided_by) BETWEEN 1 AND 200),
  CHECK (entity_a < entity_b),
  CHECK ((status = 'open') = (decided_at IS NULL))
);

CREATE UNIQUE INDEX review_items_open_pair_idx ON review_items (entity_a, entity_b) WHERE status = 'open';
CREATE INDEX review_items_open_created_at_idx ON review_items (created_at) WHERE status = 'open';

-- Keys several real things share, marked at runtime (next to the configured platformKeys).
CREATE TABLE platform_keys (
  type text NOT NULL CHECK (type ~ '^[a-z][a-z0-9]*(_[a-z0-9]+)*$'),
  value text NOT NULL CHECK (char_length(value) BETWEEN 1 AND 300),
  note text CHECK (char_length(note) <= 500),
  created_at timestamptz NOT NULL,
  PRIMARY KEY (type, value)
);
