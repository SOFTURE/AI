# Plan: jobs-queue-pools

## Approach
- `options.ts`: `pools` (record, `concurrency` 1 to 100, default 1, names checked like queues) and queue `pool`
  (optional); a queue naming an undefined pool is refused.
- `server/pools.ts`: `countFreeClaims` (own room capped by the pool's room) and `orderQueuesForClaims` (pool queues
  with room first, oldest due pending job first; no read when no pool has room and two queues).
- `run-job-worker.ts` and `tick.ts` claim in that order with that room; a failed order read claims nothing that round.

## Phases
1. **Test-first** (`tests/pools.test.ts`): option parsing; room capping; order; worker runs a pool one at a time,
   oldest due first, a queue outside runs beside; tick the same; failed order read in worker and tick.
2. **Implement** the approach.
3. README (options table, "Running the worker"), CHANGELOG, version 0.1.20.

## Done when
- New tests green (the order test is red with the configured order); all jobs tests, typecheck, lint, CI green;
  0.1.20 released.

## Progress
- [x] 1 Tests (`tests/pools.test.ts`, 14 tests; the worker order test starts `reel.draft:2` first without ordering)
- [x] 2 Implementation (`options.ts`, `server/pools.ts`, `run-job-worker.ts`, `tick.ts`; 447 of 447 jobs tests;
  `tests/module.test.ts` expects the parsed default `pools: {}`)
- [x] 3 Docs and version (README, CHANGELOG, 0.1.20; typecheck, ESLint clean)
