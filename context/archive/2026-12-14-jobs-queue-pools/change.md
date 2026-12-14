---
change_id: jobs-queue-pools
title: "jobs: queues that must take turns share a pool"
status: archived
roadmap_item: null
branch: claude/jobs-queue-pools
created: 2026-12-14
updated: 2026-12-14
archived_at: 2026-12-14
---

## Intent
Several queues can share one limit: `pools: { <name>: { concurrency } }` and the queue option `pool` make one worker
process (and one tick) run at most the pool's `concurrency` jobs of all its queues together, besides each queue's own
`concurrency`. When the pool has room, the queue with the oldest due pending job is claimed first, so the queue named
first never starves the others.

## Context
- Found by an adopting app (a video worker on a shared 2 vCPU host): a render (628 s) and a draft (427 s) of two
  queues, each with `concurrency: 1`, ran at the same moment; the worker took 87 % CPU and host load reached 14. The
  app wants its heavy queues (render, draft, edit, build) to take turns while light queues keep running beside them.
- Today `concurrency` is per queue only (`run-job-worker.ts` and `tick.ts`: `getQueue(...).concurrency - slots.size`).
  Running the heavy queues in a second worker process would not help: each queue would still claim on its own.

## Constraints
- Backwards compatible: both options are optional; with no pool, claims are exactly as before (no extra read).
- Per worker process, like `concurrency`; documented.

## Notes
- Frame skipped: the cause is measured (two heavy jobs at once in the app's metrics) and the need is generic.
