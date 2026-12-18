# Research: billing-sales-feed-1827

## How things work today (master 2e4de38, billing 0.12.0)
- Provider payments: `recordPayment` inserts `billing.payments` and grants in one transaction; `refundPayment`
  (full and partial, through `applyChargeState`) and `failRefund` change the row under the account, entitlement and
  payment locks (`src/server/payments.ts`). Each returns the access change that `notifyAccessChanged` reports after
  commit (`granted` / `refunded`).
- Manual payments: `recordManualGrant` closes the open request (`getClosedRequestColumns` clears the invoice details)
  and inserts `billing.manual_grants` with the quoted price; `revokeManualGrant` takes it back
  (`src/server/grants.ts`). Trial extensions: `extendTrialManually` (`src/server/trials.ts`).
- `AccessChange` is `"granted" | "refunded" | "trial_extended"`; trials and expiry are derived from dates, no change
  is recorded for them.
- Privacy: `deleteBillingUserData` deletes every billing row of the account; every table references `auth.users`
  with `ON DELETE CASCADE`.
- Admin role: `billing({ adminRole })`, checked from the session by `authorizeRole`; for a token's user,
  `findUserRoles(ctx, { id, email })` from `@softure-ai/auth/server` gives the same answer (rows plus `adminEmails`).
- `@softure-ai/mcp-access/tokens`: `createMcpAccessContext(config)`, `requireApiToken(ctx, request, { scopes })`,
  `apiTokenErrorResponse(refusal)`; a scope the app did not declare in `mcpAccess({ apiTokens })` throws.
- Tests run on PGlite (`tests/support.ts`); lock races on a real Postgres when `SOFTURE_TEST_POSTGRES_URL` is set.
- No package depends on `@softure-ai/billing` (only `examples/next-app`, by path), so a minor bump breaks no range.

## Ordering across concurrent writers
A sequence value is taken at insert but becomes visible at commit, so two writers can commit out of order and a
reader that already moved past the later value would skip the earlier one. Options: a lag window (loses nothing only
probabilistically), filtering by `pg_snapshot_xmin` (a stuck idle transaction stalls the feed), or one advisory
transaction lock taken just before the insert and held to commit (inserts happen in commit order). Billing writes are
rare (payments, grants), so the lock costs nothing in practice; taking it as the last step keeps the existing lock
order intact (no deadlock: nothing is locked after it).

## What the change touches
- `migrations/0014_create_feed_events.sql`, `src/schema.ts`, `module.json` (tables, version), `src/server/feed.ts`
  (new), `src/server/payments.ts`, `src/server/grants.ts`, `src/server/trials.ts`, `src/server/privacy.ts`,
  `src/server/index.ts`, `src/options.ts`, `src/contract.ts`, `src/feed/index.ts` (new entry), `package.json`,
  README, CHANGELOG, tests.
