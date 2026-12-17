-- One-to-one mail from a connected mailbox (queueOutreach): the queue of first mails and follow-ups with their content
-- (outreach_messages), and the replies read back from the mailbox (outreach_replies). A message waits here until the
-- dispatcher sends it in a slot of its mailbox's day; the send itself goes through the delivery ledger under the scope
-- `outreach:<scope>`, so a message never goes out twice. The address is kept only to send and is deleted with the row
-- (eraseOutreachRecipient); recipients are matched by recipient key.
-- The suppression list also learns two sources: `reply` (an opt-out in an answer, the recipient's own, which a new
-- consent lifts) and `bounce` (a delivery report: the address takes no mail).
-- Rollback: DROP TABLE mailing.outreach_replies; DROP TABLE mailing.outreach_messages;
--   DELETE FROM mailing.suppressions WHERE source IN ('reply', 'bounce');
--   ALTER TABLE mailing.suppressions DROP CONSTRAINT suppressions_source_check;
--   ALTER TABLE mailing.suppressions ADD CONSTRAINT suppressions_source_check CHECK (source IN ('one-click', 'page', 'operator')); then
--   DELETE FROM softure.migrations WHERE module = 'mailing' AND version = 7;

CREATE TABLE outreach_messages (
  id uuid PRIMARY KEY,
  mailbox text NOT NULL CHECK (mailbox ~ '^[A-Za-z][A-Za-z0-9_-]{0,31}$'),
  -- What the message is about, unique per recipient, e.g. `campaign-7:first` or `campaign-7:follow-up-1`.
  scope text NOT NULL CHECK (scope ~ '^[a-z0-9][a-z0-9._:-]*$' AND length(scope) <= 119),
  recipient_key text NOT NULL CHECK (recipient_key ~ '^[A-Za-z0-9_-]{43}$'),
  to_address text NOT NULL CHECK (length(to_address) BETWEEN 3 AND 254),
  -- The app's id of what the message is about (a lead, a contact), for its own lookups and onReply.
  owner_id text CHECK (length(owner_id) BETWEEN 1 AND 128),
  subject text NOT NULL CHECK (length(subject) BETWEEN 1 AND 998),
  text_body text NOT NULL CHECK (length(text_body) BETWEEN 1 AND 100000),
  html_body text CHECK (length(html_body) <= 500000),
  -- A follow-up names the message whose conversation it continues; it goes out only after that one was sent.
  follows_id uuid REFERENCES outreach_messages (id) ON DELETE CASCADE,
  skip_if_replied boolean NOT NULL,
  status text NOT NULL CHECK (status IN ('queued', 'claimed', 'sent', 'rejected', 'skipped', 'cancelled')),
  -- Claims so far; an outcome is written only by the holder of the latest claim.
  attempts integer NOT NULL CHECK (attempts >= 0),
  not_before timestamptz NOT NULL,
  claimed_at timestamptz,
  sent_at timestamptz,
  -- The local date of the send in the mailbox's time zone: the day whose cap it used.
  sent_on date,
  provider_message_id text CHECK (length(provider_message_id) BETWEEN 1 AND 256),
  provider_thread_id text CHECK (length(provider_thread_id) BETWEEN 1 AND 256),
  -- The Message-ID the mail went out with, without angle brackets: the module's own until the provider names another
  -- (Gmail replaces it). A follow-up answers it in In-Reply-To.
  rfc_message_id text NOT NULL CHECK (rfc_message_id ~ '^[^<>@\s]+@[^<>@\s]+$' AND length(rfc_message_id) <= 256),
  -- Why a message was rejected or skipped: a mailing.* error code.
  reason text CHECK (reason ~ '^mailing\.[a-z_]+$'),
  created_at timestamptz NOT NULL,
  UNIQUE (scope, recipient_key),
  CHECK (follows_id IS NULL OR follows_id <> id),
  CHECK (status <> 'claimed' OR claimed_at IS NOT NULL),
  CHECK ((status = 'sent') = (sent_at IS NOT NULL)),
  CHECK (status <> 'sent' OR (provider_message_id IS NOT NULL AND sent_on IS NOT NULL)),
  CHECK ((status IN ('rejected', 'skipped')) = (reason IS NOT NULL))
);

CREATE INDEX outreach_messages_due ON outreach_messages (mailbox, not_before, created_at) WHERE status = 'queued';
CREATE INDEX outreach_messages_day ON outreach_messages (mailbox, sent_on) WHERE status = 'sent';
CREATE INDEX outreach_messages_thread ON outreach_messages (mailbox, provider_thread_id) WHERE provider_thread_id IS NOT NULL;
CREATE INDEX outreach_messages_recipient ON outreach_messages (recipient_key, created_at);
CREATE INDEX outreach_messages_follows ON outreach_messages (follows_id) WHERE follows_id IS NOT NULL;
CREATE INDEX outreach_messages_owner ON outreach_messages (owner_id) WHERE owner_id IS NOT NULL;

CREATE TABLE outreach_replies (
  id uuid PRIMARY KEY,
  mailbox text NOT NULL CHECK (mailbox ~ '^[A-Za-z][A-Za-z0-9_-]{0,31}$'),
  -- The mailbox's own id of the reply: a reply is stored once.
  provider_message_id text NOT NULL CHECK (length(provider_message_id) BETWEEN 1 AND 256),
  -- The one-to-one message whose conversation the reply is in.
  message_id uuid NOT NULL REFERENCES outreach_messages (id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('reply', 'auto-reply', 'bounce', 'opt-out')),
  received_at timestamptz NOT NULL,
  -- The reply's text without the quoted part.
  text_body text NOT NULL CHECK (length(text_body) <= 100000),
  created_at timestamptz NOT NULL,
  UNIQUE (mailbox, provider_message_id)
);

CREATE INDEX outreach_replies_message ON outreach_replies (message_id);

-- Was: CHECK (source IN ('one-click', 'page', 'operator')), unnamed in 0001.
ALTER TABLE suppressions DROP CONSTRAINT suppressions_source_check;
ALTER TABLE suppressions ADD CONSTRAINT suppressions_source_check CHECK (source IN ('one-click', 'page', 'operator', 'reply', 'bounce'));
