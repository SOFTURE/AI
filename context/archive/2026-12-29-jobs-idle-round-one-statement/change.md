---
change_id: jobs-idle-round-one-statement
title: "jobs: an idle worker round is one statement, a tool can wait for a job, and an attempt reports its wait"
status: archived
roadmap_item: null
issue: null
branch: claude/project-thread-wc4b5j
created: 2026-12-29
updated: 2026-12-29
archived_at: 2026-12-29
---

## Intent
A worker with many queues can poll several times a second without loading the database: a round first asks, in one
statement, which of its queues have anything to claim, and claims only those. A caller that waits for a job it
enqueued has one helper for it (`waitForJob`), and every attempt reports how long the job waited to be claimed.

## Context
- An adopting app runs 57 queues in one worker and has tools that enqueue a job and wait for it in the same request.
  Its production numbers (20 hours): the jobs ran 0.1 to 0.8 s, the calls took about a second more. One trace: the job
  was enqueued at .017 and claimed about 1.05 s later, the worker's `pollIntervalMs` (1000).
- Lowering `pollIntervalMs` is the option that exists, but a round sends four statements per queue (`claimJobs`:
  abandoned cancels, exhausted leases, the queue's pause, the claim) plus the pool order: about 230 statements a
  second for that app when idle, so a 200 ms poll would send over a thousand.
- The app has three copies of the same loop that polls `getJob` every 200 to 300 ms until the job ends.
- Its metrics know an attempt's duration but not how long the job waited for a worker, so the split above had to be
  read from log lines and a trace.

## Constraints
- Same claims, same order, same outcomes: a queue is skipped only when the claim would have changed nothing.
- No migration. No `LISTEN/NOTIFY` (a dedicated connection and its outage handling are a larger change).
- Guards are statement counts, never durations.
- Patch release: 0.1.29.

## Notes
- `frame` skipped: the cause is measured (the trace and the run lines in Context) and the change keeps behaviour.
