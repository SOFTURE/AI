-- The last reply sync of every mailbox with a reader (syncOutreachReplies), for the admin page: when it ran, how it
-- ended, and when a sync last found its history point expired, so messages in between were not read (a gap). The
-- cursor itself stays in the jobs sync cursors. No personal data.
-- Rollback: DROP TABLE mailing.outreach_syncs; then
--   DELETE FROM softure.migrations WHERE module = 'mailing' AND version = 9;

CREATE TABLE outreach_syncs (
  mailbox text PRIMARY KEY CHECK (mailbox ~ '^[A-Za-z][A-Za-z0-9_-]{0,31}$'),
  synced_at timestamptz NOT NULL,
  -- started: the first sync, which only stored the history point; ok: read to the end or to the page limit;
  -- gap: the point had expired and the sync started again from now; unavailable or refused: the mailbox did not answer.
  outcome text NOT NULL CHECK (outcome IN ('started', 'ok', 'gap', 'unavailable', 'refused')),
  -- The last sync that ended in a gap; kept after later syncs, so the page can still show it.
  gap_at timestamptz,
  CHECK (outcome <> 'gap' OR gap_at IS NOT NULL)
);
