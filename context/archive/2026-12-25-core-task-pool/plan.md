# Plan: core-task-pool

## Approach
A new Node-only entry `@softure-ai/core/tasks` in `foundation/core/src/tasks/`:
- `serve-tasks.ts`: `serveTasks(tasks)` for the worker script; answers `{ id, ok, value | error }` messages. It imports
  only `node:worker_threads` at run time (a test worker loads it with type stripping).
- `task-pool.ts`: `createTaskPool(options)` with `run(owner, name, ...args)`, `runForState(owner, stateKey, name,
  ...args)` and `close()`. Results are `Result<value, TaskPoolFailureCode>`: `core.task_queue_full`,
  `core.task_timeout`, `core.task_worker_exited`, `core.task_pool_closed`. A task that throws rejects with a
  `TaskError` (its name and message) as a bug; in-process the original error propagates.
- Scheduling: a free slot takes, among the owners allowed to start (running fewer than `max(1, workers - 1)` tasks),
  in order of least recent start, each owner's first queued task whose state is not running elsewhere; it prefers a
  task whose state the slot holds (last `statesPerWorker`, default 4). Slots start workers lazily, stop them after
  `idleMs`, and drop a worker that timed out or exited (its states with it).
- `readTaskPoolSettings(env, prefix)`: `workers`, `timeoutMs`, `idleMs`, `maxQueuedPerOwner` from the environment,
  clamped, defaults for a missing or invalid value.
- Tracing: `traceTask(spanName, run)` hook; `run(record)` reports `task.queue_ms`, `task.warm`, `task.outcome`; span
  name `<spanPrefix>.<task>` (default prefix `task`).

## Phases
### Phase 1: pool, worker side, settings
- Tests first: `foundation/core/tests/task-pool-2048.test.ts` (in-process: fairness, queue cap refusal with nothing
  computed, owner B's first task before A's third, affinity choice, one state never on two slots, timeout, close,
  thrown error, trace attributes, option validation; settings parsing and clamping) and
  `task-pool-worker-2048.test.ts` (a real worker: run, warm flag, timeout terminates and the next task gets a new
  worker, idle stop, thrown error).
- `src/tasks/*`, `src/tasks/index.ts`, `./tasks` export in package.json.
- Done when: the new tests pass, `npm run typecheck`, lint, core tests and `tests/repo` pass.
### Phase 2: docs
- README section, CHANGELOG `## Unreleased` entry.

## Progress
- [x] Phase 1: pool, worker side, settings (cb64652; the tests import a module that did not exist; the idle-death test
  failed 1 of 8 against the first draft (a worker that died between tasks was reused); after:
  `npx vitest run foundation/core tests/repo` green, `npm run typecheck` and ESLint green)
- [x] Phase 2: docs (cb64652, same commit: README "Task pool" and section 6, CHANGELOG `## Unreleased`)
