# Implementation review: core-task-pool

Verdict: approve.

- Entry: `./tasks` is exported with the source condition and stays out of `softure.workers`; the root entry is
  unchanged and `tests/repo/workers-entries.test.ts` passes. No new dependency.
- Scheduler: one code path for both modes. Fairness caps an owner at `max(1, workers - 1)` running tasks and orders
  owners by their last start; the queue cap counts waiting tasks only and refuses before anything is queued. Affinity
  picks only among the tasks fairness allows; a task whose state runs elsewhere waits without blocking other owners
  (test "never runs one state on two slots").
- Failure paths: timeout and a worker exit drop the worker and its states; a late answer is ignored through the slot
  generation; `close()` settles waiting and running tasks once. A worker that died while idle is replaced on the
  next start (found during review, fixed with a test that failed first).
- Errors as values for expected outcomes, `TaskError` rejection for a throwing task; owner ids never reach the span.
- Idle workers are `unref`ed, so a CLI exits; a running task keeps the process alive.
- Out of scope, recorded: an import-graph guard in `/testing` (the issue lists it as optional); the fairness test the
  issue proposes runs on the in-process pool, which needs no fake worker.
- Tests: `task-pool-2048.test.ts` (22) and `task-pool-worker-2048.test.ts` (8, real worker threads).
