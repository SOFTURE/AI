# Research: core-task-pool

## Findings
- `foundation/core/package.json` exports `.`, `./next`, `./cli`, `./og`; `softure.workers` lists `.`, `./next`, `./og`
  and `tests/repo/workers-entries.test.ts` asserts that list exactly. A `./tasks` entry outside it may import
  `node:worker_threads` (as `./cli` imports Node modules).
- Expected failures in core are `Result` values with namespaced codes (`result.ts`, e.g. `core.http_unreachable`);
  exceptions are for programming errors.
- No core module traces; `@softure-ai/observability` exposes `traceStage(name, run)` on `@opentelemetry/api`. Core
  cannot depend on observability (the reverse dependency exists), so tracing is a hook the app wires.
- `worker_threads` messages are structured clones: plain data, `Date`, `Map` survive; functions do not. A worker is
  stopped with `terminate()`, which is the only way to stop a synchronous computation.
- Node 22.18+ strips TypeScript types by default, so a test can start a real worker from a `.ts` file that imports
  nothing at run time except Node modules (CI runs Node 22).
- Reference in the issue: an adopting app's 372-line pool with the same rules, its worker script and a fairness test
  with a fake worker.

## Options
1. One scheduler for both modes, with a slot abstraction: a slot runs a task either in a `Worker` or in-process
   (chosen). The fairness and affinity rules are tested in-process with tasks the test controls; one real-worker test
   covers the transport, the timeout termination and the idle stop.
2. Separate in-process implementation: duplicates the rules and lets them drift.

## Risks
- In-process mode cannot stop a synchronous task at its timeout; the caller still gets the timeout failure on time
  and the late result is dropped. Documented.
- Owner ids may be personal data: they are not put on spans.
