---
change_id: jobs-get-jobs
title: "jobs: getJobs reads many jobs in one query"
status: archived
roadmap_item: null
issue: null
branch: claude/jobs-get-jobs
created: 2026-12-11
updated: 2026-12-11
archived_at: 2026-12-11
---

## Intent

An adopting app's list page shows a build job and a run job per row and reads each with `getJob`: two queries per row,
up to 100 for a page of 50, on a 2 vCPU server under CPU pressure (server render p50 0.95 s, p90 2.6 s). The package
has no batch read, so the app cannot read a page of jobs in a fixed number of queries. `getJobs(ctx, ids)` answers the
jobs with these ids in one query.

## Context

- `getJob` (`modules/jobs/src/server/admin.ts`) parses the id with `parseJobId` and selects one row.
- `listRecentJobs` filters by status, not by id.

## Constraints

- Additive: `getJob` and every other export unchanged.
- Bounded input, so a caller cannot turn it into a table scan.

## Notes

- Frame and research skipped: one read function next to `getJob`, the need measured in the adopting app.

## Done

- `getJobs`, `MAX_GET_JOBS` in `@softure-ai/jobs/server`; README, CHANGELOG; 0.1.17.
