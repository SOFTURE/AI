---
change_id: jobs-enqueue-follow-up
title: "jobs: enqueueJob can queue a follow-up behind a running job instead of joining it"
status: archived
roadmap_item: null
issue: null
branch: claude/project-thread-qtsm2g
created: 2026-12-29
updated: 2026-12-29
archived_at: 2026-12-29
---

## Intent
`enqueueJob` gains `whileRunning: "follow-up"`: a call whose dedup key is held by a running job queues one follow-up
job behind it (joined by later calls) instead of returning the running job. An app that enqueues "process what I just
wrote" stops losing work when the running job has already read its input.

## Context
- An adopting app enqueues an indexing job with a per-account dedup key after every sync step. When the sync commits
  new rows while the indexing job is past its last read but not yet finished, the enqueue returns the running job
  (`isDuplicate: true`) and the new rows wait for a five-minute sweep. Its end-to-end onboarding test failed once on
  exactly this window (two index runs overlapping a sync continuation, job id gaps from `ON CONFLICT` inserts).
- `runScheduleNow` already has this rule for schedules (alternating keys `schedule` and `schedule.next`).
- `enqueueJob` lives in `modules/jobs/src/server/enqueue.ts`.

## Constraints
- Default stays `"join"`: no behaviour change for existing callers.
- Joining a pending job is always safe (it has not started), so the option never adds a job while one is pending.
- Needs `dedupKey`; `enqueueJobs` refuses the option (out of scope).
- Patch release: 0.1.28.

## Notes
- `frame` skipped: the problem and the precedent (`runScheduleNow`) are known; the measured window is in Context.
