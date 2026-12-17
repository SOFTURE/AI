# Research: jobs-rate-limit-per-key

## Current state
- `modules/jobs/src/options.ts` `rateLimitSchema`: union of `{ minGapMs, jitterMs }` and `{ max, perSeconds }`.
- `modules/jobs/src/server/queue-state.ts` `lockPacedBudget`: locks the queue's `queue_state` row `FOR UPDATE`, checks the
  pause, then either the gap (`next_allowed_at`, one claim per call) or the fixed window (`window_started_at`,
  `window_count`). `claimJobs` (`claim.ts`) wraps budget, `claimDue` and `spend` in one transaction; an unpaced queue
  only reads the pause.
- Callers of `claimJobs`: the worker (`run-job-worker.ts`), `tick.ts`, `run-due.ts`; none needs a new input.
- Pending due index `jobs_pending_due_idx (queue, run_at, id) WHERE status = 'pending'`.
- Crawler: `crawlerJobQueues` sets `rateLimit: { minGapMs, jitterMs }`; `handler.ts` `getHourlyCapWait` counts
  `tasks.fetched_at` in the last hour and returns `pauseQueueLater("crawler.hourly_limit", wait)`; tested in
  `tests/crawl.test.ts` ("pauses a source at its hourly cap ...").
- Tests run on PGlite (`createTestDatabase`), migrations from `migrations/`.

## Options considered
1. Keep the fixed window, add a combined shape and a key column on `queue_state`: smallest change, but a fixed window
   lets 2 × max through around its edge, looser than the crawler's rolling cap.
2. Rolling window from a claim log per key (chosen): exact "at most max in any perSeconds", one row per claim of a
   capped queue, pruned to the window, indexed by `(queue, rate_key, claimed_at)`.
3. Token bucket: smooth, but not "X per hour" as the consumers state it.

## Key choice per claim
A keyed claim first picks the keys that have due jobs and an open budget (gap passed, fewer than `max` claims in the
window), oldest due job first, at most `limit` keys; then, per key, locks its gate row with `SKIP LOCKED`, recomputes
the budget under the lock and claims that key's due jobs. The queue-wide case is the same path with the key `''` for
every job.
