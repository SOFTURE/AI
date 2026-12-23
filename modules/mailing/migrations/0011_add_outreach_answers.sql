-- An answer to a reply (queueOutreach({ answers })): the reply sync keeps who a reply came from and its Message-ID, and
-- a queued message may name the reply it answers. An answer goes to that sender, in the reply's conversation, with
-- In-Reply-To on the reply's Message-ID; it is also a follow-up of the message the reply matched (follows_id).
-- Replies stored before this migration have no sender and cannot be answered.
-- Rollback: ALTER TABLE mailing.outreach_messages DROP COLUMN answers_id;
--   ALTER TABLE mailing.outreach_replies DROP COLUMN rfc_message_id;
--   ALTER TABLE mailing.outreach_replies DROP COLUMN from_address; then
--   DELETE FROM softure.migrations WHERE module = 'mailing' AND version = 11;

-- The reply's sender, lowercase, without a display name; NULL when the header was missing or unreadable.
ALTER TABLE outreach_replies ADD COLUMN from_address text CHECK (length(from_address) BETWEEN 3 AND 254);
-- The reply's own Message-ID without angle brackets; NULL when it had none or a malformed one.
ALTER TABLE outreach_replies ADD COLUMN rfc_message_id text CHECK (rfc_message_id ~ '^[^<>@\s]+@[^<>@\s]+$' AND length(rfc_message_id) <= 256);
-- The reply a message answers; the answer goes with the reply (and with its message).
ALTER TABLE outreach_messages ADD COLUMN answers_id uuid REFERENCES outreach_replies (id) ON DELETE CASCADE;
ALTER TABLE outreach_messages ADD CONSTRAINT outreach_messages_answers_follow CHECK (answers_id IS NULL OR follows_id IS NOT NULL);

CREATE INDEX outreach_replies_from ON outreach_replies (from_address) WHERE from_address IS NOT NULL;
CREATE INDEX outreach_messages_answers ON outreach_messages (answers_id) WHERE answers_id IS NOT NULL;
