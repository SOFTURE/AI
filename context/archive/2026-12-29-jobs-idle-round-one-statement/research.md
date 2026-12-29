# Research: jobs-idle-round-one-statement

- The loop (`src/worker/run-job-worker.ts`) and the tick (`src/server/tick.ts`) share the round: `orderQueuesForClaims`
  (`src/server/pools.ts`, one read whenever a pool with two or more queues has room, so every idle round of an app
  with a pool), then `claimJobs` per queue with free slots.
- `claimJobs` (`src/server/claim.ts`) per queue: `cancelAbandonedJobs` (running, lease ended, cancel asked),
  `failExhaustedLeases` (running, lease ended, no attempts left), `getQueuePause`, `claimDue` (`isDue`: pending and
  due, or running with an ended lease and attempts left). Every write of the four touches only rows that are
  `pending` with `run_at <= now` or `running` with `locked_until <= now`. A queue with no such row is a no-op.
- Indexes: `jobs_pending_due_idx (queue, run_at, id) WHERE status = 'pending'` and
  `jobs_running_lease_idx (queue, locked_until) WHERE status = 'running'` serve exactly that predicate.
- The pool order needs, per contested queue, the oldest due pending `run_at`: the same read can return it.
- `runDueJobs` (`src/server/run-due.ts`) drains queue by queue until nothing is due; it is not a polling loop and
  stays as it is.
- `record` (`src/server/process.ts`) builds the `onJobAttempt` event and the `job run succeeded` line; the claimed
  job carries `runAt`, `createdAt` and `claimedAt`.
- `getJob` (`src/server/admin.ts`) is the read a waiting caller repeats.
- Tests with exact events and lines: `tests/attempt-hook.test.ts`, `tests/run-log.test.ts`; the order tests are in
  `tests/pools.test.ts`; the loop and the tick in `tests/worker.test.ts`, `tests/tick.test.ts`.
- README: options table (`pollIntervalMs`), "Running the worker", the hook's event, limits ("Polling, no
  LISTEN/NOTIFY").
