-- Deliverability: DMARC aggregate reports, the bounce, reply and complaint events an app reports, the latest state of
-- every health check, and the recipient's mailbox provider group on the delivery ledger (for rates per provider).
-- Recipients stay keys (getRecipientKey); a group is a coarse label such as `gmail` or `other`, never a domain.
-- Rollback: DROP TABLE mailing.deliverability_checks; DROP TABLE mailing.deliverability_events;
--   DROP TABLE mailing.dmarc_records; DROP TABLE mailing.dmarc_reports;
--   DROP INDEX mailing.deliveries_sent_finished_at; ALTER TABLE mailing.deliveries DROP COLUMN recipient_group;
--   DELETE FROM softure.migrations WHERE module = 'mailing' AND version = 7;

-- The recipient's mailbox provider group when the delivery was claimed; null for rows written before this version
-- and for imported rows.
ALTER TABLE deliveries ADD COLUMN recipient_group text
  CONSTRAINT deliveries_recipient_group_check CHECK (recipient_group ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(recipient_group) <= 32);

CREATE INDEX deliveries_sent_finished_at ON deliveries (finished_at) WHERE status = 'sent';

-- One DMARC aggregate report (RFC 7489 appendix C), once per reporter and report id.
CREATE TABLE dmarc_reports (
  org_name text NOT NULL CHECK (length(org_name) BETWEEN 1 AND 255),
  report_id text NOT NULL CHECK (length(report_id) BETWEEN 1 AND 255),
  -- The domain the published policy covers.
  domain text NOT NULL CHECK (length(domain) BETWEEN 1 AND 253),
  begin_at timestamptz NOT NULL,
  end_at timestamptz NOT NULL,
  policy text,
  received_at timestamptz NOT NULL,
  PRIMARY KEY (org_name, report_id),
  CHECK (end_at >= begin_at)
);

CREATE INDEX dmarc_reports_begin_at ON dmarc_reports (begin_at);

-- A report's rows: one sending source and its evaluated result. `passed` is the DMARC verdict (aligned DKIM or SPF).
CREATE TABLE dmarc_records (
  org_name text NOT NULL,
  report_id text NOT NULL,
  row_index integer NOT NULL CHECK (row_index >= 0),
  source_ip text NOT NULL CHECK (length(source_ip) BETWEEN 2 AND 45),
  message_count integer NOT NULL CHECK (message_count >= 0),
  disposition text NOT NULL CHECK (disposition IN ('none', 'quarantine', 'reject')),
  dkim text NOT NULL CHECK (dkim IN ('pass', 'fail')),
  spf text NOT NULL CHECK (spf IN ('pass', 'fail')),
  passed boolean NOT NULL,
  header_from text NOT NULL CHECK (length(header_from) <= 253),
  PRIMARY KEY (org_name, report_id, row_index),
  FOREIGN KEY (org_name, report_id) REFERENCES dmarc_reports (org_name, report_id) ON DELETE CASCADE
);

-- A bounce, reply or complaint the app reported for a delivery, once per kind, scope and recipient.
CREATE TABLE deliverability_events (
  kind text NOT NULL CHECK (kind IN ('bounce', 'reply', 'complaint')),
  scope text NOT NULL CHECK (scope ~ '^[a-z0-9][a-z0-9._:-]*$' AND length(scope) <= 128),
  recipient_key text NOT NULL CHECK (recipient_key ~ '^[A-Za-z0-9_-]{43}$'),
  recipient_group text NOT NULL CHECK (recipient_group ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(recipient_group) <= 32),
  -- `hard` or `soft` for a bounce; null otherwise.
  bounce_type text CHECK (bounce_type IN ('hard', 'soft')),
  occurred_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL,
  PRIMARY KEY (kind, scope, recipient_key),
  CHECK ((kind = 'bounce') = (bounce_type IS NOT NULL))
);

CREATE INDEX deliverability_events_occurred_at ON deliverability_events (occurred_at);

-- The latest state of every health check refreshDeliverability runs: DNS, blocklists, rates, DMARC.
CREATE TABLE deliverability_checks (
  check_id text PRIMARY KEY CHECK (length(check_id) BETWEEN 1 AND 300),
  status text NOT NULL CHECK (status IN ('ok', 'warn', 'bad', 'n/a', 'unknown')),
  -- A short machine-readable reason, e.g. `listed`, `monitor-only`, `rate`.
  finding text NOT NULL CHECK (length(finding) BETWEEN 1 AND 64),
  -- The measured value of a rate check (0 to 1), or null.
  value double precision,
  -- The sample behind a rate check (sends or messages), or null.
  sample integer,
  checked_at timestamptz NOT NULL,
  -- When the status last changed.
  changed_at timestamptz NOT NULL
);
