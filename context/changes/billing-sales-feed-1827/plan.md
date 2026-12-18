---
change_id: billing-sales-feed-1827
---

# Plan: billing-sales-feed-1827

## Approach
An outbox ledger, `billing.sales_events` (migration 0014), filled by `recordSalesEvent(tx, …)` inside each change's
transaction, read by `listSalesEvents` with a `(tx_id, seq)` cursor below the snapshot horizon, and exposed by two
route handlers in a new entry `./feed` that authenticate with `requireApiToken` and the billing admin role.

Event types and their amount (minor units, the payment's currency):
- `payment.recorded`: a provider checkout paid; the amount charged.
- `payment.refunded` / `payment.partially_refunded`: the amount newly refunded by this step (a full refund: the rest).
- `refund.failed`: the amount billing had counted and gives back (only when above 0).
- `grant.recorded`: a manual grant; its price (null for lifetime without a plan), invoice details of the request it
  answered.
- `grant.revoked`: a revoked manual grant; its price.
- `trial.extended`: no amount; `access.endsAt` is the new trial end.
Invariant: per payment, sum(refunded) - sum(refund.failed) = `payments.refunded_amount`.

Each event: `id` (uuid), `type`, `occurredAt`, `accountId`, `email` (read at request time from `auth.users`),
`planId`, `amount`, `currency`, `provider` (`stripe`, `manual`), `providerRef` (the checkout id, or the manual grant id),
`access` (`{ status, endsAt }` after the change; null for backfilled events), `invoice` (`{ name, taxId, address }` or
null), `channel` (from `billing({ feed: { getAccountChannel } })`, else null).

## Phases
### Phase 1: ledger and writers (TDD)
- Tests first: every writer records its event in its transaction and nothing on a refusal or duplicate; the refund
  invariant over partial, full, failed and kept refunds; backfill of rows stored before the migration.
- Migration 0014 (table, CHECKs, `(tx_id, seq)` index, user index, FK cascade, backfill), schema, `recordSalesEvent`.
- Done when: `npx vitest run modules/billing` passes.

### Phase 2: reader and routes (TDD)
- Tests first: paging returns every event once in order across types; a cursor is opaque and a bad one is refused;
  an event of a transaction still open is withheld and later returned, never skipped (real Postgres test, skips
  locally); erasure removes the account's events; export lists them.
- Route tests: no token 401, wrong scope 403 `mcp-access.api_scope_missing`, non-admin 403 `billing.feed_forbidden`,
  bad `after` / `limit` 400, unknown query keys 400, rate limit 429, database down 503 with no detail, success with
  `cache-control: no-store`; plans route returns the configured plans.
- `listSalesEvents`, `getAccountChannel` (deduplicated per page, a throw logged by label and read as null),
  `./feed` entry, exports, optional peer `@softure-ai/mcp-access`.

### Phase 3: security review, docs, release
- Security review of the diff (auth order, enumeration, injection, data exposure, DoS, logging), fixes in place.
- README (config, scope, curl, event shape, privacy), CHANGELOG, version 0.13.0, manifest `tables`.
- Gates: typecheck, lint, tests, build.

## Decisions (auto)
- Outbox table instead of deriving the feed from the existing tables: those keep only cumulative state and give no
  gap-free order.
- Cursor on `(tx_id, seq)` below `pg_snapshot_xmin(pg_current_snapshot())`: a consumer never misses an event that
  commits after a later one.
- The routes live in a new entry `./feed` with `@softure-ai/mcp-access` as an optional peer, so the `./next` entry keeps
  its imports and apps without mcp-access change nothing.
- Both routes need the scope `billing:feed` (read) and the `adminRole`: a token is personal, so a feed of every
  account's sales only answers an admin's token. Plans go behind the same check for one rule.
- Time-based changes (trial started, access expired) are not events: they are not recorded anywhere and the consumer
  has `access.endsAt`. The issue's `trial_started`/`expired`/`revoked` map to `grant.revoked` and the ends.
- Backfill: one `payment.recorded` per payment, one refund event with the net refunded amount, grants and revokes,
  trial extensions; no `refund.failed` (the net already counts them); `access` null.
- The e-mail is joined at read time, so a changed address shows the current one and nothing is copied.
- Invoice details are copied onto `grant.recorded` (the request clears its own on close): the consumer matches a
  buyer by tax ID. Erased with the account.
- `limit` 1 to 500, default 100.
- Release: minor 0.13.0 (a migration and a new entry), bumped in this PR.

## Progress
- [ ] Phase 1: ledger and writers (TDD)
- [ ] Phase 2: reader and routes (TDD)
- [ ] Phase 3: security review, docs, release
