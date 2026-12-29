# Plan: jobs-idle-round-one-statement

## Approach
1. `listClaimableQueues(ctx, queues, running)` in `src/server/pools.ts`: among `queues` with free slots
   (`countFreeClaims`), one statement reads the queues that hold a pending job that is due or a running job whose
   lease ended, with the oldest due pending `run_at` of each. It answers those queues in claim order: the queues of
   contested pools first, oldest due first (as `orderQueuesForClaims` does), then the rest in the given order. No
   queue with a free slot: no read, an empty list. The loop and the tick call it in place of `orderQueuesForClaims`
   and claim only what it names. `orderQueuesForClaims` is removed (internal, not exported from the package).
2. `waitForJob(ctx, jobId, { timeoutMs, intervalMs?, maxIntervalMs?, signal? })` in `src/server/wait.ts`, exported
   from `/server`: reads the job until it is `succeeded`, `failed` or `cancelled` (`{ kind: "ended", job }`), is not
   there (`{ kind: "gone" }`), or the time is up or the signal aborts (`{ kind: "timeout", job }`). The step starts at
   `intervalMs` (50) and grows by a quarter per read up to `maxIntervalMs` (250). Real time (`Date.now`), since it
   sleeps.
3. `JobAttemptEvent.waitMs` and `waitMs` on the `job run succeeded` line: from when the job was due (`runAt`, or
   `createdAt` when later) to its claim (`claimedAt`), never negative; 0 when the claim time is unknown.

## Decisions (auto)
- D1 One read per round instead of `LISTEN/NOTIFY`: no dedicated connection, works on the tick and on PGlite, and the
  idle round's cost stops depending on the number of queues, so an app can set a short `pollIntervalMs`.
- D2 `pollIntervalMs` keeps its default (1000): an app with a waiting caller lowers it; the README says so.
- D3 The read's predicate is wider than `isDue` on purpose (any running job with an ended lease): the cancel and the
  exhausted-lease writes must still run.
- D4 `waitMs` on a job claimed again after a lost lease counts from the same due time, so it includes the lost
  attempt; documented.
- D5 `waitForJob` reads `getJob` (the whole row): its callers want the job's `resultRef` and `lastError`.

## Phase 1
- Red first, `tests/pools.test.ts`: `listClaimableQueues` names only queues with work, in the pool order; a queue
  whose only work is an ended lease (reclaimable, exhausted, cancel asked) is named; no free slot: no read; a paused
  queue with a due job is still named (the claim decides). `tests/worker.test.ts`: an idle round of a worker with
  three queues and a pool sends one statement, and the same with nine queues (a counting proxy on the handle); a
  job enqueued while idle runs; an exhausted lease is failed and an abandoned cancel is cancelled by the loop.
  `tests/tick.test.ts`: an idle tick sends no claim statement per queue. `tests/wait.test.ts`: ended, gone, timeout
  with the last job, abort, the reads of a wait (a count for a job that ends after the third read), bad options.
  `tests/attempt-hook.test.ts`, `tests/run-log.test.ts`: `waitMs` exact.
- Implement, README (options table note, "Waiting for a job", the event, the limits line), CHANGELOG `## 0.1.29`,
  version bump and lockfile.
- Done when: the jobs tests, typecheck, lint, the language gate and the jobs build are green.

## Risks and rollback
- A predicate narrower than the claim's would leave a job unclaimed: the tests name each of the four writes. Rollback:
  revert the PR; apps on 0.1.29 lose nothing by going back.

## Progress
- [x] Phase 1 (4afe143): the existing suite first showed what the change moves (13 tests: the order tests, the outage
  lines, the exact event and line), then the new tests. `tests/pools.test.ts` `listClaimableQueues` 6 passed (only
  queues with work, pool order, not-due and leased jobs left out, an ended lease named and settled by the claim, no
  free slot: no read, one statement at 3 and at 43 queues); `tests/worker.test.ts` an idle worker sends at most one
  statement a round with 3 and with 30 queues; `tests/wait.test.ts` 7 passed; `waitMs` exact in
  `tests/attempt-hook.test.ts` (400 and 300 ms) and `tests/run-log.test.ts`. jobs suite 543 passed, 1 skipped;
  typecheck, ESLint and the language gate clean; version 0.1.29 (package, manifest, module, lockfile). Not red-first
  for `listClaimableQueues`: its tests were written after the function (test-after), each against the claim it
  stands in for. The package build runs in CI (it needs the other packages built first).
