-- Drafts an app's AI wrote, waiting for a person to approve them, and every version of each.
-- Rollback: DROP TABLE drafts.versions; DROP TABLE drafts.drafts; then
--   DELETE FROM softure.migrations WHERE module = 'drafts' AND version = 1;
CREATE TABLE drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- App-defined, e.g. `reply` or `follow-up`; one of the kinds in drafts({ kinds }).
  kind text NOT NULL CHECK (kind ~ '^[a-z][a-z0-9_-]{0,39}$'),
  -- The app's entity the draft is about, e.g. a mail thread id.
  subject_id text NOT NULL CHECK (char_length(subject_id) BETWEEN 1 AND 200),
  -- What the AI saw when it wrote the first version.
  context jsonb NOT NULL,
  title text CHECK (char_length(title) BETWEEN 1 AND 500),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 100000),
  status text NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'superseded', 'sent', 'failed')),
  -- The newest version's number; title and body above are that version.
  version integer NOT NULL CHECK (version >= 1),
  -- When an approved draft goes out; null sends at once.
  send_at timestamptz,
  remind_at timestamptz,
  -- Why the send failed: an error code, never a message.
  error_code text CHECK (char_length(error_code) BETWEEN 1 AND 200),
  -- What the app's send returned, e.g. the sent message's id.
  external_id text CHECK (char_length(external_id) BETWEEN 1 AND 500),
  decided_by text CHECK (char_length(decided_by) BETWEEN 1 AND 200),
  decided_at timestamptz,
  sent_at timestamptz,
  superseded_by uuid REFERENCES drafts (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  CHECK ((status = 'pending') = (decided_at IS NULL)),
  CHECK ((status = 'sent') = (sent_at IS NOT NULL)),
  CHECK ((status = 'failed') = (error_code IS NOT NULL)),
  CHECK (status = 'superseded' OR superseded_by IS NULL)
);

-- The inbox never shows two pending answers to one subject: a new draft supersedes the pending one.
CREATE UNIQUE INDEX drafts_one_pending_idx ON drafts (kind, subject_id) WHERE status = 'pending';
-- The inbox (newest first, per status and kind) and the reminder job's scan.
CREATE INDEX drafts_status_idx ON drafts (status, kind, created_at DESC);
CREATE INDEX drafts_subject_idx ON drafts (subject_id, kind);
CREATE INDEX drafts_remind_idx ON drafts (remind_at) WHERE remind_at IS NOT NULL;

CREATE TABLE versions (
  draft_id uuid NOT NULL REFERENCES drafts (id) ON DELETE CASCADE,
  version integer NOT NULL CHECK (version >= 1),
  -- generated: the first AI answer; revised: an AI answer to feedback; edited: a person's own change.
  source text NOT NULL CHECK (source IN ('generated', 'revised', 'edited')),
  title text CHECK (char_length(title) BETWEEN 1 AND 500),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 100000),
  -- The change a person asked for (revised only).
  feedback text CHECK (char_length(feedback) BETWEEN 1 AND 4000),
  -- Who asked for the version: the app's user id; null for a draft the app generated on its own.
  actor_id text CHECK (char_length(actor_id) BETWEEN 1 AND 200),
  -- The model that wrote it; null for a person's edit or a draft the app wrote itself.
  model text CHECK (char_length(model) BETWEEN 1 AND 200),
  created_at timestamptz NOT NULL,
  PRIMARY KEY (draft_id, version),
  CHECK ((source = 'revised') = (feedback IS NOT NULL))
);
