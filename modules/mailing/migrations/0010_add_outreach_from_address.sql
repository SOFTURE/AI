-- The sender a one-to-one message goes out from when the app gave one (queueOutreach({ from })): an address or
-- `Name <address>` on the domain of the mailbox's own `from`, e.g. a campaign's alias. NULL sends from the mailbox's
-- `from`. A follow-up keeps its first message's sender.
-- Rollback: ALTER TABLE mailing.outreach_messages DROP COLUMN from_address; then
--   DELETE FROM softure.migrations WHERE module = 'mailing' AND version = 10;

ALTER TABLE outreach_messages ADD COLUMN from_address text CHECK (length(from_address) BETWEEN 3 AND 320);
