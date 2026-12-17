---
change_id: jobs-rate-limit-per-key
title: "jobs: combined rate limit (minimum gap and a rolling cap) per rate key; crawler uses it for its hourly cap"
status: archived
roadmap_item: null
branch: claude/project-thread-yt1osq
created: 2026-12-17
updated: 2026-12-17
archived_at: 2026-12-17
---

## Intent
A queue's `rateLimit` paces claims with a minimum gap, a cap per period, or both, for the whole queue or for every
rate key on its own (`perKey: true`, `enqueueJob({ rateKey })`). The cap is a rolling window: at most `max` claims in
any `perSeconds`. `@softure-ai/crawler` maps its `maxPerHour` onto it and drops its own hourly count. Issue #1814.

## Context
- `rateLimit` today is a union: `{ minGapMs, jitterMs }` or `{ max, perSeconds }` (a fixed window that starts with its
  first claim), state in `jobs.queue_state` (`next_allowed_at`, `window_started_at`, `window_count`).
- The crawler passes its pacing as the gap and counts `maxPerHour` itself in the handler (`getHourlyCapWait`, rolling,
  over `tasks.fetched_at`), pausing the queue with `crawler.hourly_limit`.
- One-to-one sending in mailing (#1795) needs a gap and a cap per mailbox, all mailboxes in one queue.

## Scope
- `modules/jobs`: options schema, `enqueueJob({ rateKey })`, claim path, migration 0012 (`jobs.rate_key`,
  `rate_gates`, `rate_claims`, the old pacing columns of `queue_state` dropped), README, CHANGELOG, tests; minor bump.
- `modules/crawler`: `crawlerJobQueues` maps `maxPerHour`; the handler's hourly count goes; README, CHANGELOG, tests;
  dependency on the new jobs version.
- Out of scope: `modules/mailing` (parallel work there; it adopts `perKey` in #1795), limits that change per key at
  runtime (warm-up), limits shared across queues.

## Decisions (auto)
- One shape `{ minGapMs?, jitterMs?, max?, perSeconds?, perKey? }`; a gap part, a cap part or both, each part complete
  (`max` with `perSeconds`). The existing two shapes are valid inputs of it.
- Rolling window from a claim log (`jobs.rate_claims`, pruned to the window on each claim), not a fixed window: the
  crawler's cap was rolling ("in any hour") and a fixed window allows twice the cap across its edge.
- Gap state and the lock that serializes claims of one key in `jobs.rate_gates (queue, rate_key)`; a key another worker
  is claiming is skipped (`SKIP LOCKED`), so a busy key never makes the others wait. Queue-wide pacing is the key `''`.
- `jobs.rate_key text NOT NULL DEFAULT ''`; a `rateKey` on a queue without `perKey` is stored and ignored, so an app can
  turn `perKey` on or off in its configuration without breaking its enqueue calls.
- The crawler's cap now counts claims of the source's queue (every run, also one that ends refused by robots.txt or in
  a transient failure), not only fetches that gave a page: stricter, never looser. `crawler.hourly_limit` is removed
  from the error union: crawler 0.1.0 was never published, so no app can depend on it.
- Pacing state of `queue_state` is dropped, not migrated: after the upgrade a paced queue may claim once more than its
  gap or cap would have allowed. Stated in the changelog.

## Notes
- frame skipped: the owner approved the split (combined rate limit in jobs) in the project chat on 2026-12-17.

## Done
`rateLimit` takes a gap, a rolling cap or both, per queue or per rate key (`perKey`, `enqueueJob({ rateKey })`),
enforced at the claim through `jobs.rate_gates` (SKIP LOCKED) and the claim log `jobs.rate_claims` (migration 0012).
The crawler hands `maxPerHour` to its queue's `rateLimit` and no longer counts or pauses on its own. Tests: 5 new
pacing tests and option/enqueue cases in jobs, the crawler's cap held at the claim and released after the hour.
jobs 0.1.22, crawler 0.1.1.
