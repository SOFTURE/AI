---
change_id: jobs-enqueue-jobs-2100
title: "jobs: enqueueJobs, many jobs queued in one statement (issue #2100)"
status: archived
roadmap_item: null
issue: 2100
branch: claude/project-thread-qg9xmw
created: 2026-12-26
updated: 2026-12-26
archived_at: 2026-12-26
---

## Intent
`@softure-ai/jobs/server` gains `enqueueJobs(ctx, inputs)`, the write counterpart of `getJobs`: up to 500 jobs queued
with one `INSERT ... VALUES` (plus one read of the live jobs behind the batch's dedup keys when some already exist),
answering per entry what `enqueueJob` answers. A handler that queues N follow-ups stops sending 2 x N statements.
Closes #2100.

## Context
- Issue #2100 (`enhancement`, `pkg: jobs`), measured in an adopting app: about 450 of 1,156 statements of an hourly
  sweep are single enqueues.
- `enqueueJob` lives in `modules/jobs/src/server/enqueue.ts`; the statement counter is `countStatements`
  (`@softure-ai/db/testing`, #2050).

## Constraints
- Same input per entry as `enqueueJob`, same stored rows, same answer shape, order kept.
- Runs on the given handle, so it joins the caller's transaction.
- Every entry is checked before anything is written.
- Out of scope: batch claim, batch cancel, worker changes.
- Patch release (jobs dependents use `^0.1.x`); 0.1.26 is already on npm, so the release is 0.1.27.

## Notes
- `frame` skipped: the issue names the problem, the API and the tests.
