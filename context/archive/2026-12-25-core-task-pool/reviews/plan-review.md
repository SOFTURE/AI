# Plan review: core-task-pool

Verdict: approve.

- The entry is Node-only and stays out of `softure.workers`, so the Workers guard keeps passing and the root entry
  gains no `node:` import.
- Fairness, the queue cap and affinity live in one scheduler used by both modes, so the in-process tests prove the
  rules the worker mode runs; the real-worker test covers what only a worker can show (termination, replacement,
  idle stop, warm state).
- Expected outcomes (refusal, timeout, a worker that died, a closed pool) are values; a throwing task is a bug and
  rejects, as AGENTS.md asks.
- Tracing through a hook keeps core free of OpenTelemetry and keeps owner ids off spans.
- Note for implement: a task whose state is running must not block other owners, only wait itself; a timed-out slot
  must forget its states.
