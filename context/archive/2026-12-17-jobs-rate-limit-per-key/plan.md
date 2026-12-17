# Plan: jobs-rate-limit-per-key

## Approach
One pacing path in jobs for queue-wide and keyed limits: a gate row per `(queue, rate_key)` serializes claims and
holds the gap; a claim log gives the rolling cap. The crawler hands its cap to that path.

## Phases
1. **jobs: options and enqueue.** `rateLimitSchema` becomes one object with optional gap and cap parts (refined: at
   least one part, `max` with `perSeconds`, `jitterMs` only with `minGapMs`) and `perKey` (default false).
   `enqueueJob({ rateKey })` (1 to 200 characters), stored in `jobs.rate_key`. Tests: the combined shape parses, the
   old shapes still parse, an incomplete part throws, an invalid `rateKey` throws.
2. **jobs: migration and claim.** Migration 0012: `jobs.rate_key text NOT NULL DEFAULT ''`, `rate_gates`, `rate_claims`
   with its index, the pacing columns of `queue_state` dropped; schema.ts follows. `lockPacedBudget` is replaced by a
   keyed claim (`claimPaced`): pause check, candidate keys with an open budget, per key a `SKIP LOCKED` gate lock, the
   budget recomputed, `claimDue` filtered by key, gap and log written, the log pruned. Tests (test-first): gap and cap
   together, rolling window (claims at t=0 and t=40 of a 60 s window; at t=60 one more, at t=100 the next), per-key
   budgets independent, unkeyed jobs share one budget, a busy key does not hold back the others, existing rateLimit
   tests stay green.
3. **crawler.** `crawlerJobQueues` adds `max: maxPerHour, perSeconds: 3600` when set; the handler's hourly count goes;
   the hourly-cap test rewritten to claims through jobs (the second task waits for the window, attempts kept).
4. **Docs and release.** jobs README (options table, pacing section), CHANGELOG, minor bump (0.2.0); crawler README,
   CHANGELOG, dependency `^0.2.0`, patch bump.

## Done when
- New tests red before, green after; jobs and crawler suites green; typecheck, ESLint, language gate, build and CI
  green; PR merged with `Closes #1814`.

## Progress
- [x] 1 jobs: options and enqueue (option and enqueue tests: combined shape, refused incomplete parts, rateKey bounds; red before: the old schema refused `{ minGapMs, max, perSeconds }` and had no `rateKey`)
- [x] 2 jobs: migration and claim (`src/server/rate-limit.ts`, migration 0012; 5 new pacing tests: rolling window, gap and cap together, per-key budgets with a shared unkeyed budget, a spent key passed over, a queue without `perKey`; jobs suite 462 passed)
- [x] 3 crawler (`crawlerJobQueues` maps `maxPerHour`, handler count removed, `crawler.hourly_limit` removed; crawler suite 37 passed, 1 skipped)
- [x] 4 Docs and release (jobs README and CHANGELOG 0.1.22, kept in 0.1.x so the 14 dependents' `^0.1.21` ranges still match; crawler README, CHANGELOG 0.1.1, depends on `^0.1.22`)
