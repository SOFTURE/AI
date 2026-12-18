# Implementation review: billing-sales-feed-1827

Verdict: approve.

## Checked
- Every writer appends its events as the last step of its transaction: `recordPayment` after the grant columns,
  `runPaymentChange` after `run` (refund, partial refund, failed refund with a kept charge state), `recordManualGrant`
  after the grant row, `revokeManualGrant` after the take-back, `extendTrialManually` after the extension row. The
  advisory lock is therefore taken after the account, entitlement and row locks in every path, so it cannot close a
  lock cycle.
- Refusals and repeated deliveries return before any append (`getUnchanged` carries no events; refused extensions and
  grants return an `err` before the append).
- The invoice details are read from the request before `getClosedRequestColumns` clears them, and only from an open
  request of the same account (the conditional update right after still decides).
- `payment.refunded` carries the money a delivery newly counts (`total - refundedAmount`, the full amount less what
  was refunded before for the completing refund), so a partial and a completing refund add up to the payment.
- The reader joins `auth.users` (current e-mail; erased accounts drop out with their rows), pages by `seq` with
  `limit + 1` for `hasMore`, keeps the given cursor on an empty page, and resolves channels once per account per page.
- The routes check the token (address and token buckets) before the database is read for billing, answer refusals
  with `apiTokenErrorResponse`, and log only the error label on a failure.
- The backfill SQL is exercised by a test that re-runs it over recorded history.

## Findings
- None blocking. Concurrency of the advisory lock is argued, not raced in a test: PGlite has one connection, and the
  real-Postgres race suite needs `SOFTURE_TEST_POSTGRES_URL`; the lock is a single `pg_advisory_xact_lock` call.
