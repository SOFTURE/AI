-- Sales events: an append-only ledger of every recorded sale change (a provider payment, a refund step, a failed
-- refund, a manual grant, a revoked grant, a trial extension), written in the transaction of the change, so another
-- system reads the sales through `listSalesEvents` (`billingFeedRoute`) instead of the cumulative rows.
-- The feed pages by (tx_id, seq): `seq` is taken at insert, not at commit, so it alone could pass a row whose
-- transaction commits later; below `pg_snapshot_xmin(pg_current_snapshot())` every transaction has finished, so a
-- reader that pages by the transaction id first never skips one. An account's events go with it (ON DELETE CASCADE
-- and the privacy contributor).
-- Rows stored before this migration are backfilled: one `payment.recorded` per payment, its net refunded amount as
-- one refund event (failed refunds are already netted out), every manual grant and revoke, every trial extension;
-- `access_status` stays NULL on them, except a trial extension, which carries its end.
-- Rollback: DROP TABLE billing.sales_events; then
--   DELETE FROM softure.migrations WHERE module = 'billing' AND version = 14;
CREATE TABLE sales_events (
  seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  -- The writing transaction, for the feed's horizon (see above).
  tx_id xid8 NOT NULL DEFAULT pg_current_xact_id(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN (
    'payment.recorded', 'payment.refunded', 'payment.partially_refunded', 'refund.failed',
    'grant.recorded', 'grant.revoked', 'trial.extended'
  )),
  occurred_at timestamptz NOT NULL,
  plan_id text CHECK (length(plan_id) BETWEEN 1 AND 64),
  -- In the currency's minor unit: what was charged, refunded, given back or granted for.
  amount bigint CHECK (amount >= 0),
  currency text CHECK (currency ~ '^[A-Z]{3}$'),
  -- The adapter (`stripe`, `manual`) and its reference: the checkout id, or the manual grant's id.
  provider text CHECK (provider ~ '^[a-z][a-z0-9-]*$' AND length(provider) <= 32),
  provider_ref text CHECK (length(provider_ref) BETWEEN 1 AND 255),
  -- Where the account stood after the change; NULL on backfilled rows.
  access_status text CHECK (access_status IN ('trial', 'paid', 'free', 'read_only')),
  access_ends_at timestamptz,
  -- The invoice details of the request a manual grant answered (the request clears its own when it closes).
  invoice_name text CHECK (length(invoice_name) BETWEEN 1 AND 200 AND invoice_name !~ '[\x01-\x1f\x7f-\x9f]'),
  invoice_tax_id text CHECK (length(invoice_tax_id) BETWEEN 1 AND 32 AND invoice_tax_id !~ '[\x01-\x1f\x7f-\x9f]'),
  invoice_address text CHECK (length(invoice_address) BETWEEN 1 AND 500 AND invoice_address !~ '[\x01-\x1f\x7f-\x9f]'),
  CONSTRAINT sales_events_price_pair CHECK ((amount IS NULL) = (currency IS NULL)),
  CONSTRAINT sales_events_provider_pair CHECK ((provider IS NULL) = (provider_ref IS NULL)),
  CONSTRAINT sales_events_ends_with_status CHECK (access_ends_at IS NULL OR access_status IS NOT NULL),
  CONSTRAINT sales_events_invoice_on_grants CHECK (invoice_name IS NULL OR type = 'grant.recorded'),
  CONSTRAINT sales_events_name_with_address CHECK ((invoice_name IS NULL) = (invoice_address IS NULL)),
  CONSTRAINT sales_events_tax_id_with_name CHECK (invoice_tax_id IS NULL OR invoice_name IS NOT NULL)
);

CREATE INDEX sales_events_cursor ON sales_events (tx_id, seq);
CREATE INDEX sales_events_user_id ON sales_events (user_id);

INSERT INTO sales_events (user_id, type, occurred_at, plan_id, amount, currency, provider, provider_ref, access_status, access_ends_at)
SELECT user_id, type, occurred_at, plan_id, amount, currency, provider, provider_ref, access_status, access_ends_at
FROM (
  SELECT user_id, 'payment.recorded' AS type, paid_at AS occurred_at, plan_id, amount, currency, provider,
    checkout_id AS provider_ref, NULL::text AS access_status, NULL::timestamptz AS access_ends_at, 0 AS step, id::text AS row_key
  FROM payments
  UNION ALL
  SELECT user_id, CASE status WHEN 'refunded' THEN 'payment.refunded' ELSE 'payment.partially_refunded' END,
    COALESCE(refunded_at, refunds_seen_at, paid_at), plan_id, refunded_amount, currency, provider, checkout_id, NULL, NULL, 1, id::text
  FROM payments WHERE refunded_amount > 0
  UNION ALL
  SELECT user_id, 'grant.recorded', granted_at, plan_id, amount, currency, 'manual', id::text, NULL, NULL, 0, id::text
  FROM manual_grants
  UNION ALL
  SELECT user_id, 'grant.revoked', revoked_at, plan_id, amount, currency, 'manual', id::text, NULL, NULL, 1, id::text
  FROM manual_grants WHERE status = 'revoked'
  UNION ALL
  -- A trial extension carries its new end, like a new one.
  SELECT user_id, 'trial.extended', extended_at, NULL, NULL, NULL, NULL, NULL, 'trial', ends_at, 0, id::text
  FROM trial_extensions
) AS history
ORDER BY occurred_at, row_key, step;
