# Research: jobs-lease-survives-stalls

## How it works today
- `src/server/leased-run.ts`: `setInterval(heartbeatMs)` (default `leaseSeconds / 3`); each tick first calls
  `abortPastLease()` (local lease end passed → WARN "job lease ran out while it could not be extended", abort), then
  runs `heartbeatJob` unless one is in flight. An error waits a full beat before the next try.
- `heartbeatJob` (`src/server/claim.ts`) updates `locked_until` where `isHeld(claimed)`: id, `running`, claim token.
  It does not look at `locked_until`, so an extension after the lease end succeeds while no other claim took the job.
- `claimDue` re-claims a running job only when `locked_until <= now`, and changes the claim token; the old claim's
  writes are refused from then on.
- `src/worker/run-job-worker.ts` `stop()`: waits `shutdownGraceMs` (default 20 s) for every running job, then
  aborts and `releaseJob`s the rest (attempt given back).
- `src/server/process.ts` `runClaimedJob`: a throw is logged `error` "job handler threw" unless the signal is a
  cancel; an abort by a lost lease or shutdown ends `stale`.

## Evidence (adopting app, production, 2026-12-11 UTC)
- Loki: 02:47:28 render, draft and edit in one burst ("ran out" x2, "lease lost" x1); 02:56:13 three "ran out" in
  4 ms; 03:16:02 the render again, then `jobs.lease_expired`. No "could not extend" line in the window.
- Prometheus `nodejs_eventloop_delay_max_seconds{service_name="…-worker"}`: 31.98 s (02:48), 46.14 s (02:57),
  50.63 s (03:17); otherwise under 4 s. Unknown "CPU starvation or database" resolved: the loop was held, the
  database answered.

## Options
1. Heartbeat in a worker thread with its own database connection: survives a held loop, but needs a second pool,
   a separately bundled thread file in every app image, and cannot run against PGlite in tests. Rejected (cost, and
   fencing already makes a late extension safe).
2. Late tick extends first (chosen): past the local lease end with no heartbeat in flight and no failure since the
   last success, ask for the extension; `held` → go on (WARN with how late), `lost` → abort. A hanging heartbeat or
   one that failed past the lease end still aborts.
3. Per-queue `heartbeatSeconds` and `shutdown: "release"`, so the app can give heavy queues a long lease without a
   slow cancel and hand them back at once on a deploy.

## Risks
- A job whose loop is held while another worker takes it runs twice for the overlap: unchanged from today, the fence
  refuses the stale outcome.
