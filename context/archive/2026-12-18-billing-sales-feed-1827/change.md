---
change_id: billing-sales-feed-1827
title: "billing: read-only sales feed and plans endpoints behind a scoped API token (issue #1827)"
status: archived
roadmap_item: null
issue: 1827
branch: claude/project-thread-ig0elx
created: 2026-12-18
updated: 2026-12-18
archived_at: 2026-12-18
---

## Intent
An adopting app (an outbound lead tool that sells the owner's own products) needs to learn, per product, who bought
what, so it can move a contacted company to the "customer" stage and stop its sequence. Today each product would have
to write its own admin endpoint. `billing` records every payment, refund and grant; `mcp-access/tokens` issues scoped
API tokens for plain HTTP routes. What is missing is a ready, read-only endpoint in `billing` that exposes those
records to another system, safely: these are payment records, so the endpoint must hold against abuse. Issue #1827.

## Scope
- An append-only `billing.sales_events` ledger written in the same transaction as every recorded sale change
  (provider payment, refund, failed refund, manual grant, revoked grant, trial extension), with a backfill of the
  history already stored.
- `listSalesEvents` (`/server`): oldest first, an opaque cursor that never skips an event committed late.
- `billingFeedRoute` and `billingPlansRoute` in a new entry `@softure-ai/billing/feed` (`GET`), behind
  `requireApiToken` with the scope `billing:feed` and the `adminRole` check; strict query validation; no-store.
- Optional `getAccountChannel` resolver in `billing({ feed })`.
- Erasure and export through the privacy contributor; README, CHANGELOG, a minor release.
- A security review of the new endpoints (owner's request in the project thread).
- Out of scope: the lead generator app; time-based access changes (a trial or a period running out) are not events,
  the consumer reads `access.endsAt`.

## Decisions (auto)
- Recorded in `plan.md`.

## Notes
- frame skipped: the issue states the problem, the consumer and the acceptance.

## Done
`@softure-ai/billing` 0.13.0: `billing.sales_events` (migration 0014, with a backfill) records every payment, refund
step, failed refund, manual grant, revoke and trial extension in the change's own transaction; `listSalesEvents`
pages it oldest first by `(tx_id, seq)` below the snapshot horizon, so no event is skipped; `billingFeedRoute` and
`billingPlansRoute` (`@softure-ai/billing/feed`) serve it behind an mcp-access API token with the `billing:feed` scope
and `adminRole`. An adopting app installs `@softure-ai/mcp-access`, declares the scope and mounts the two routes
(README §4, "Sales feed").
