-- The sales feed (billingFeedRoute in @softure-ai/billing/feed): one row per event billing reports to another
-- system, written in the transaction of the change it reports, read oldest first after a cursor. `seq` is the cursor;
-- every writer takes one transaction-level advisory lock (BILLING_FEED_LOCK_KEY in src/server/feed.ts) just before
-- its insert, as the last step of its transaction, so the identities become visible in the order they were taken and
-- a reader that moved past one never misses an earlier one that commits late. `id` is the event's stable id for the
-- consumer. Invoice details are copied from the request a manual grant answered (the request clears its own when it
-- closes); they go with the account (ON DELETE CASCADE, and the privacy erase).
-- The money events billing recorded before this migration are backfilled in the order they happened; access changes
-- were never stored, so the feed has them from now on.
-- Rollback: DROP TABLE billing.feed_events; then
--   DELETE FROM softure.migrations WHERE module = 'billing' AND version = 14;
CREATE TABLE feed_events (
  seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN (
    'payment.recorded', 'payment.refunded', 'refund.failed',
    'access.granted', 'access.refunded', 'access.trial_extended'
  )),
  occurred_at timestamptz NOT NULL,
  -- The plan of the payment, grant or refund; NULL for a trial extension.
  plan_id text CHECK (length(plan_id) BETWEEN 1 AND 64),
  -- Money events: what was paid, refunded or given back, in the currency's minor unit.
  amount bigint CHECK (amount >= 0),
  currency text CHECK (currency ~ '^[A-Z]{3}$'),
  -- `stripe`, another adapter's name, or `manual` for a grant typed in by an admin.
  provider text CHECK (provider ~ '^[a-z][a-z0-9-]*$' AND length(provider) <= 32),
  -- The provider's checkout id (a Stripe Checkout Session), or the manual grant's id.
  provider_reference text CHECK (length(provider_reference) BETWEEN 1 AND 255),
  invoice_name text CHECK (length(invoice_name) BETWEEN 1 AND 200),
  invoice_tax_id text CHECK (length(invoice_tax_id) BETWEEN 1 AND 32),
  invoice_address text CHECK (length(invoice_address) BETWEEN 1 AND 500),
  -- Access events: the first instant the access the change is about no longer covers (NULL for lifetime access, or
  -- when no paid access is left).
  ends_at timestamptz,
  CONSTRAINT feed_events_amount_with_currency CHECK ((amount IS NULL) = (currency IS NULL)),
  CONSTRAINT feed_events_money_shape CHECK (
    type NOT IN ('payment.recorded', 'payment.refunded', 'refund.failed')
    OR (amount IS NOT NULL AND provider IS NOT NULL AND provider_reference IS NOT NULL AND plan_id IS NOT NULL)
  ),
  CONSTRAINT feed_events_tax_id_with_name CHECK (invoice_tax_id IS NULL OR invoice_name IS NOT NULL)
);

CREATE INDEX feed_events_user_id ON feed_events (user_id);

INSERT INTO feed_events (user_id, type, occurred_at, plan_id, amount, currency, provider, provider_reference)
SELECT user_id, type, occurred_at, plan_id, amount, currency, provider, provider_reference
FROM (
  SELECT user_id, 'payment.recorded' AS type, paid_at AS occurred_at, plan_id, amount, currency, provider,
    checkout_id AS provider_reference
  FROM payments
  UNION ALL
  SELECT user_id, 'payment.refunded', COALESCE(refunded_at, refunds_seen_at, paid_at), plan_id, refunded_amount,
    currency, provider, checkout_id
  FROM payments
  WHERE refunded_amount > 0
  UNION ALL
  SELECT p.user_id, 'refund.failed', f.failed_at, p.plan_id, f.amount, p.currency, p.provider, p.checkout_id
  FROM refund_failures f
  JOIN payments p ON p.id = f.payment_id
  UNION ALL
  SELECT user_id, 'payment.recorded', granted_at, plan_id, amount, currency, 'manual', id::text
  FROM manual_grants
  WHERE amount IS NOT NULL
  UNION ALL
  SELECT user_id, 'payment.refunded', revoked_at, plan_id, amount, currency, 'manual', id::text
  FROM manual_grants
  WHERE amount IS NOT NULL AND status = 'revoked'
) AS history
ORDER BY occurred_at, type;
