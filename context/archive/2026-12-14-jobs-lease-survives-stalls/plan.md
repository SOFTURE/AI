# Plan: jobs-lease-survives-stalls

## Approach
- `options.ts`: queue `heartbeatSeconds` (optional, int ≥ 1, at most half of `leaseSeconds`, checked) and
  `shutdown: "wait" | "release"` (default `wait`).
- `leased-run.ts`: a `setTimeout` chain instead of `setInterval`. Each beat: past the lease end with a heartbeat in
  flight or a failure since the last success → abort (as today); otherwise extend. `held` after the lease end → WARN
  "job lease extended after its worker was held; its handler goes on" with `lateMs`. An error → next try after
  1 s, doubling up to the beat. Period: `heartbeatMs` option ?? `heartbeatSeconds` ?? lease / 3.
- `run-job-worker.ts` `stop()`: jobs of `shutdown: "release"` queues are aborted and released at once
  ("job handed back for the next worker"), the rest wait the grace period as today.
- `process.ts`: a throw after the worker aborted the handler (not a cancel) is WARN "job handler stopped after its
  job was taken from it".

## Phases
1. **Test-first** (`tests/lease-stall.test.ts`, `tests/worker.test.ts`, `tests/process.test.ts`): a handler that
   blocks the loop for longer than the lease keeps its job and succeeds; a stall while another claim took the job
   aborts; a failed extension is retried before the next beat; `heartbeatSeconds` sets the beat and is refused above
   half the lease; `shutdown: "release"` hands back at once with the attempt given back while a `wait` queue still
   gets the grace; an abort-caused throw logs WARN, a real throw ERROR. Existing hang/fail tests stay green.
2. **Implement** the approach.
3. README (options table, "Running the worker"), CHANGELOG, version 0.1.19.

## Done when
- New tests red before, green after; typecheck, lint, language gate, build, CI green; 0.1.19 released.

## Progress
- [x] 1 Tests (8 new in `tests/worker.test.ts`: held loop keeps the job; held loop with another claim aborts; late
  extension failing aborts; failed extension retried within 1 s (3011 ms before the change); answer after success
  ignored; `heartbeatSeconds` beat; `heartbeatSeconds` above half refused; `shutdown: "release"` hands back at once
  with a WARN, no ERROR. The held-loop, retry, heartbeatSeconds and hand-back tests were red before the change)
- [x] 2 Implementation (`leased-run.ts` timer chain, `options.ts`, `run-job-worker.ts` `stop`/`release`, `process.ts`
  log level; 433 of 433 jobs tests; `leased-run.ts` branches 97.05 %, the one open branch is the pre-existing
  `lockedUntil` fallback)
- [x] 3 Docs and version (README options table and "A held event loop does not lose the lease", CHANGELOG, 0.1.19;
  typecheck, ESLint, language gate clean)
