---
change_id: ci-usage-runnerless-jobs-2146
title: "ci-usage: a job that never got a runner costs 0 minutes (issue #2146)"
status: archived
archived_at: 2026-12-28
roadmap_item: null
issue: 2146
branch: claude/project-thread-o17eha
created: 2026-12-28
updated: 2026-12-28
---

## Intent

`@softure-ai/ci-usage` stops billing jobs that waited in the queue and were cancelled before a runner took them. Such a
job carries a `started_at` and a `completed_at`, but no runner name and no steps, and GitHub does not bill it. The
report for 2026-12-21..28 (#2145) counted 4,911 such minutes (19%), most of the macOS estimate and every entry of
"Longest single jobs". After the change such a job counts 0 minutes, and the report names how many there were and
how long they waited, so a queue outage still shows.

## Scope

- `tools/ci-usage/src/usage.ts`, `src/collect.ts`, `src/report.ts`, `src/messages/en.ts`.
- `tools/ci-usage/tests/` (usage, collect, report, fixtures).
- `tools/ci-usage/README.md`, `CHANGELOG.md`, `package.json`; `.github/workflows/ci-usage.yml` default `cli-version`.

## Constraints

- Cached runs written by 0.1.x hold no runner name: they must be read again, never billed as before.
- The JSON stays `schemaVersion: 1` (a field is only added).

## Notes

- Frame: skipped. The issue names the function, the field and the evidence; the premise was checked against the code
  (`getJobMinutes` bills `started_at`..`completed_at` with no runner check).

## Done

- A job cancelled in the queue before a runner took it costs 0 minutes; the report notes how many there were and how
  long they waited (#2146). Released as `@softure-ai/ci-usage` 0.2.0.
