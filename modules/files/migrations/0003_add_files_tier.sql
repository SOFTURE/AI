-- Where a file's bytes live: `main`, the configured storage (the default), or `archive`, the optional second storage
-- (`files({ archive })`, a cheaper bucket) that `archiveFile` moves a file to and `restoreFile` brings it back from.
-- Rollback: first bring every archived file back (`restoreFile`), then ALTER TABLE files.files DROP COLUMN tier;
--   DELETE FROM softure.migrations WHERE module = 'files' AND version = 3;
ALTER TABLE files ADD COLUMN tier text NOT NULL DEFAULT 'main' CONSTRAINT files_tier_check CHECK (tier IN ('main', 'archive'));
