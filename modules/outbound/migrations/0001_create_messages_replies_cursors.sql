-- The outbound queue and send ledger (messages), the replies read back from the mailbox (replies) and each
-- mailbox's history point (cursors). A message is queued with its content, claimed by one dispatcher, and closed
-- with one outcome. Recipients are matched by mailing's recipient key; the address is kept only to send and is
-- deleted with the row (`eraseRecipient`).
-- Rollback: DROP TABLE outbound.cursors; DROP TABLE outbound.replies; DROP TABLE outbound.messages; then
--   DELETE FROM softure.migrations WHERE module = 'outbound' AND version = 1;

CREATE TABLE messages (
  id uuid PRIMARY KEY,
  mailbox text NOT NULL CHECK (mailbox ~ '^[a-z][a-z0-9-]{0,31}$'),
  -- What the message is about, unique per recipient, e.g. `campaign-7:first` or `campaign-7:follow-up-1`.
  scope text NOT NULL CHECK (scope ~ '^[a-z0-9][a-z0-9._:-]*$' AND length(scope) <= 128),
  recipient_key text NOT NULL CHECK (recipient_key ~ '^[A-Za-z0-9_-]{43}$'),
  to_address text NOT NULL CHECK (length(to_address) BETWEEN 3 AND 320),
  -- The app's id of what the message is about (a lead, a contact), for its own lookups.
  owner_id text CHECK (length(owner_id) BETWEEN 1 AND 128),
  subject text NOT NULL CHECK (length(subject) BETWEEN 1 AND 998),
  text_body text NOT NULL CHECK (length(text_body) BETWEEN 1 AND 100000),
  html_body text CHECK (length(html_body) <= 500000),
  -- A follow-up names the message whose thread it continues; it goes out only after that one was sent.
  follows_id uuid REFERENCES messages (id) ON DELETE CASCADE,
  skip_if_replied boolean NOT NULL,
  -- The Message-ID header, fixed before the first send so a lost answer can be checked in the mailbox.
  rfc_message_id text NOT NULL UNIQUE CHECK (rfc_message_id ~ '^<[^<>@\s]+@[^<>@\s]+>$'),
  status text NOT NULL CHECK (status IN ('queued', 'claimed', 'sent', 'rejected', 'skipped', 'cancelled')),
  -- Claims so far; an outcome is written only by the holder of the latest claim.
  attempts integer NOT NULL CHECK (attempts >= 0),
  not_before timestamptz NOT NULL,
  claimed_at timestamptz,
  sent_at timestamptz,
  -- The local date of the send in the mailbox's time zone: the day whose cap it used.
  sent_on date,
  provider_message_id text,
  provider_thread_id text,
  -- Why a message was rejected or skipped: an outbound.* error code.
  reason text CHECK (reason ~ '^outbound\.[a-z_]+$'),
  created_at timestamptz NOT NULL,
  UNIQUE (scope, recipient_key),
  CHECK (follows_id IS NULL OR follows_id <> id),
  CHECK (status <> 'claimed' OR claimed_at IS NOT NULL),
  CHECK ((status = 'sent') = (sent_at IS NOT NULL)),
  CHECK (status <> 'sent' OR (provider_message_id IS NOT NULL AND provider_thread_id IS NOT NULL AND sent_on IS NOT NULL)),
  CHECK ((status IN ('rejected', 'skipped')) = (reason IS NOT NULL))
);

CREATE INDEX messages_due ON messages (mailbox, not_before, created_at) WHERE status = 'queued';
CREATE INDEX messages_day ON messages (mailbox, sent_on) WHERE status = 'sent';
CREATE INDEX messages_thread ON messages (mailbox, provider_thread_id) WHERE provider_thread_id IS NOT NULL;
CREATE INDEX messages_recipient ON messages (recipient_key, created_at);
CREATE INDEX messages_follows ON messages (follows_id) WHERE follows_id IS NOT NULL;
CREATE INDEX messages_owner ON messages (owner_id) WHERE owner_id IS NOT NULL;

CREATE TABLE replies (
  id uuid PRIMARY KEY,
  mailbox text NOT NULL CHECK (mailbox ~ '^[a-z][a-z0-9-]{0,31}$'),
  provider_message_id text NOT NULL CHECK (length(provider_message_id) BETWEEN 1 AND 256),
  -- The outbound message whose thread the reply is in.
  message_id uuid NOT NULL REFERENCES messages (id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('reply', 'auto-reply', 'bounce', 'opt-out')),
  received_at timestamptz NOT NULL,
  -- The reply's text without the quoted part.
  text_body text NOT NULL CHECK (length(text_body) <= 100000),
  created_at timestamptz NOT NULL,
  UNIQUE (mailbox, provider_message_id)
);

CREATE INDEX replies_message ON replies (message_id);

CREATE TABLE cursors (
  mailbox text PRIMARY KEY CHECK (mailbox ~ '^[a-z][a-z0-9-]{0,31}$'),
  cursor text NOT NULL CHECK (length(cursor) BETWEEN 1 AND 256),
  updated_at timestamptz NOT NULL
);
