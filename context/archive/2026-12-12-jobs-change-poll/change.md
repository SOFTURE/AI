---
change_id: jobs-change-poll
title: "jobs: a screen that shows running work asks whether the queue changed, not the whole page"
status: archived
roadmap_item: null
branch: claude/jobs-change-poll
created: 2026-12-12
updated: 2026-12-28
archived_at: 2026-12-12
---

## Intent
A screen that shows work in progress (a list of builds, a page whose render runs, a clip being probed) re-reads its
data only when a job changed. `getJobsChange(ctx)` answers a short version of the queue's state and the count of jobs
at work; `createJobsChangeRoute` serves it behind the app's own session check; `useJobsChange` polls it and calls the
app back once per change, and once more when the queue falls idle.

## Context
- Found while an adopting app measured its panel: its running screens re-rendered in full every 3 to 4 s (945 renders
  of one page kind in 24 hours, 0.5 to 1 s of a shared server's CPU each). The screens follow many jobs at once (any
  build in a list, any probe), so `useJobStatus` (one owned job) does not fit.
- A lease renewal moves `updated_at` of a running job, so `updated_at` is not a change signal: the version is built
  from the active counts and the newest `created_at`, `claimed_at`, `progress_at`, `cancel_requested_at` and
  `finished_at`, which only move on a real change (and not when pruning deletes old rows).

## Scope
- `getJobsChange` (`/server`), `createJobsChangeRoute` (`/next`), `useJobsChange` (`/react`), the answer's contract,
  README, CHANGELOG, 0.1.18.
- Out of scope: per-owner or per-queue filters (one query over the table, an app with one operator needs none); an
  index (the table is pruned).

## Decisions (auto)
- An app callback (`onChange`) rather than a refresh built in: the module stays free of `next/navigation`.
- A fixed interval (no backoff while unchanged): a running screen shows progress; failures back off.

## Notes
- research and frame skipped: the need is measured above, the shape mirrors `createJobStatusRoute` and `useJobStatus`.
- Archived 2026-12-28: `getJobsChange`, `createJobsChangeRoute` and `useJobsChange` shipped in jobs 0.1.18; the folder was left in context/changes/ after its stamp; the skills 0.56.0 doctor (`change-not-archived`) found the folder still in context/changes/, so it was archived with the skills bump (#2143).

## Done
`getJobsChange` (one aggregate query; version from the active counts and the newest created, claimed, progress, cancel
requested and finished times), `createJobsChangeRoute` (200 / 401 / 503 / 500, no-store, no job data) and
`useJobsChange` (baseline, once per change, once on idle, pause while hidden, backoff, stop on 401). Tests lock a lease
renewal and a prune of old rows leaving the version alone. README, CHANGELOG, jobs 0.1.18.

## Roadmap handoff
- **Status:** done
- **Done:** `getJobsChange`, `createJobsChangeRoute` and `useJobsChange` shipped in jobs 0.1.18; the folder was left in context/changes/ after its stamp
