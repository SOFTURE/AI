---
change_id: billing-sales-feed-1827
---

# Research: billing-sales-feed-1827

## What exists
- `billing.payments` (one row per paid checkout, cumulative `refunded_amount`), `billing.refund_failures`,
  `billing.manual_grants` (with price and the request answered), `billing.trial_extensions`. Each change runs in one
  transaction (`recordPayment`, `refundPayment`/`applyChargeState`, `failRefund`, `recordManualGrant`,
  `revokeManualGrant`, `extendTrialManually`) and calls `notifyAccessChanged` after commit.
- None of the tables is an event log: a partial refund only moves the cumulative total; a refund failure rewrites the
  payment row. Deriving a feed from them would lose the steps and has no stable, gap-free order.
- Invoice details live on `payment_requests` only while the request is open; the closing update clears them
  (`payment_requests_details_while_open`). Stripe collects its own invoice details; billing does not store them.
- `requireApiToken` (`@softure-ai/mcp-access/tokens`, Workers-safe) counts per address before the lookup, verifies the
  sha256 of the token, counts per token, checks declared scopes; refusals map to 400/401/403/429/503 through
  `apiTokenErrorResponse`. An undeclared scope throws (setup bug).
- Roles: `findUserRoles(ctx, { id, email })` (`@softure-ai/auth/server`) includes `adminEmails`.
- Postgres commit order: a sequence value is taken at insert, not at commit, so a reader paging by `seq` can pass a
  row that commits later. The transaction id (`xid8`, `pg_current_xact_id()`) with
  `pg_snapshot_xmin(pg_current_snapshot())` gives a horizon below which every transaction has finished; paging by
  `(tx_id, seq)` below that horizon never skips (the transactional outbox pattern). PGlite (PG 17) and CI's
  postgres:16 support both.

## Risks
- A new dependency from billing to mcp-access: kept in a separate entry (`./feed`) with mcp-access as an optional
  peer, so an app without mcp-access loads nothing new.
- Personal data in a second place: the feed copies invoice details of a manual grant; it is erased with the account
  (ON DELETE CASCADE and the privacy contributor) and listed in the export.
