---
change_id: billing-sales-feed-1827
title: "billing: read-only sales feed for other systems behind a scoped API token (issue #1827)"
status: archived
roadmap_item: null
issue: 1827
branch: claude/project-thread-xtvk36
created: 2026-12-18
updated: 2026-12-18
archived_at: 2026-12-18
---

## Intent
An adopting app (an outbound lead tool that sells the owner's own products) needs to learn, per product, who bought
what, so it can move a contacted company to the "customer" stage and stop its sequence. Billing already records the
payments, refunds, failed refunds, manual grants with their invoice requests and the access changes; it gets a ready,
read-only endpoint that hands them to another system, behind a scoped API token of `@softure-ai/mcp-access`.

## Context
- Issue #1827 (labels: `enhancement`, `pkg: billing`), opened by the owner.
- `mcp-access/tokens` issues API tokens with app-declared scopes and checks them with `requireApiToken` (rate limited
  through the `api` and `api-token` buckets).

## Scope
- A new table `billing.feed_events` (migration 0014), written in the transaction of each change it reports, with a
  backfill of the money events already recorded.
- Server functions: `readBillingFeed`, `getFeedPlans`, cursor helpers (`/server`).
- A new entry `@softure-ai/billing/feed` with `billingFeedRoute` and `billingPlansRoute` (`requireApiToken` with the
  `billing:feed` scope, the token's account must hold `adminRole`); `@softure-ai/mcp-access` becomes an optional peer.
- Option `getAccountChannel(accountId)`, privacy export and erase of the feed, README, CHANGELOG, minor bump 0.13.0.
- Out of scope: pushing events to the consumer (webhooks); the consumer polls.

## Decisions (auto)
- Event types follow what billing really records: `payment.recorded`, `payment.refunded`, `refund.failed`, and the
  access changes exactly as `onAccessChanged` names them (`access.granted`, `access.refunded`,
  `access.trial_extended`). The issue's `trial_started` / `paid` / `expired` / `revoked` are not changes billing
  records (a trial and its expiry are derived from dates), so they are not invented.
- Events are stored, not derived at read time: invoice details are cleared when a request closes, and the cursor must
  give every event exactly once. A `bigint` identity is the cursor; writers take one transaction-level advisory lock
  just before the insert, as the last step of their transaction, so identities become visible in order and a reader
  never skips an event that commits late.
- A manual grant with a price is a sale (`payment.recorded`, provider `manual`, its invoice details when it answered a
  request); revoking it is `payment.refunded` for the full price. A grant without a price (lifetime given away) only
  changes access.
- A separate entry `/feed` keeps `@softure-ai/mcp-access` an optional peer: apps without it never load it.
- The account's e-mail is read when the feed is read (the current address); the channel comes from the app's
  `getAccountChannel` resolver, once per account and page.

## Notes
- frame skipped: the issue states the problem and the consumer; the shape follows existing billing records.

## Done
`@softure-ai/billing/feed` (`billingFeedRoute`, `billingPlansRoute`) and `billing.feed_events` ship in 0.13.0. Tests:
every writer's events and none for repeats or refusals, the backfill, paging exactly once in order with re-reads, cursor
and limit refusals, the channel resolver, admin detection, export and erase, and the routes (401, 403 scope, 403
non-admin, 400, 200 pages and plans, 503).
