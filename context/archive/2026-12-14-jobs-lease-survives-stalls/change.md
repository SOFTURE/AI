---
change_id: jobs-lease-survives-stalls
title: "jobs: a heavy job keeps its lease through a stalled event loop and is handed back at once on shutdown"
status: archived
roadmap_item: null
branch: claude/jobs-lease-survives-stalls
created: 2026-12-14
updated: 2026-12-14
archived_at: 2026-12-14
---

## Intent
A long job (a video render, a draft) keeps its lease when the worker's event loop is held for longer than the lease by
synchronous work or a starved CPU: a late heartbeat tick extends the lease (fenced by the claim token) instead of
aborting the handler; a failed extension is retried within seconds, not at the next beat; a queue can beat more often
than a third of its lease (`heartbeatSeconds`), so a long lease does not slow how soon a cancel is seen; a queue marked
`shutdown: "release"` hands its running jobs back at once on SIGTERM (attempt given back) instead of waiting the grace
period; a handler that throws because the worker took its job away logs a warning, not an error.

## Context
- Found by an adopting app (a video worker on a shared 2 vCPU host): during one deploy and the hour after it, six
  render, draft and edit jobs logged "job lease ran out while it could not be extended" in the same millisecond per
  burst, and a render ended `jobs.lease_expired` after its second attempt. The worker's
  `nodejs_eventloop_delay_max_seconds` read 32 s, 46 s and 50.6 s at exactly those moments; no "could not extend a
  job lease" line was logged. So the heartbeats never failed: the timer could not run while the loop was held, and
  when it finally ran, `abortPastLease` aborted a job nobody else had taken.
- Every abort of that kind logged ERROR "job handler threw" (the handler's `AbortError`), which the app's error alert
  counts.

## Constraints
- Fencing stays the guarantee: a late extension or completion never wins over another worker's claim.
- A hanging or failing heartbeat past the lease end still aborts the handler (existing tests stay).
- Backwards compatible: new options are optional; defaults keep today's behaviour except the late-tick extension and
  the log level of an abort-caused throw.

## Notes
- Frame skipped: the cause is measured (event-loop delay metric matches every lost lease to the millisecond).
