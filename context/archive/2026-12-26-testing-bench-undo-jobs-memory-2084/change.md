---
change_id: testing-bench-undo-jobs-memory-2084
title: "testing: bench restore by undo journal, proven writes, a job section, rows written, the server under a memory limit (issue #2084)"
status: archived
archived_at: 2026-12-26
roadmap_item: null
issue: 2084
branch: claude/project-thread-f51ub6
created: 2026-12-26
updated: 2026-12-26
---

## Intent

An app measures every write and every worker job with `@softure-ai/testing/bench` without building the generic parts
itself: an undo journal that puts a local Postgres back after each write and proves the data ended as it started,
writes that are checked and proven to write, a section for `@softure-ai/jobs` jobs run in process, rows written as a
metric with a budget, the benchmarked server inside a memory limit with a verdict, and a phone menu button in the
browser section (#2084, labels `enhancement`, `pkg: testing`).

## Scope

- `foundation/testing/src/bench/` (sections, run, report, budgets, server, browser; new `journal.ts`, `jobs.ts`,
  `memory-limit.ts`).
- `foundation/testing/tests/bench-*.test.ts`.
- `foundation/testing/README.md`, `CHANGELOG.md`, the version bump at release.

## Constraints

- `@softure-ai/testing` stays free of `@softure-ai/jobs` and `@softure-ai/db`: the job section takes the app's own
  `runDueJobs` call and queue call as functions, the journal takes any `query(text, params)` client (a `pg` pool).
- Existing options keep working: `benchWrites` without a journal behaves as in 0.11.0.
- Durations are never asserted; rows, statements, hashes and verdicts are.
- Control groups are Linux only and need write access; elsewhere the server runs with `--max-old-space-size` and the
  report says the kernel enforced nothing, never an error.

## Notes

- Frame: skipped. The issue names the five gaps, the proposed API and that a working version exists in an adopting app.

## Done

- Undo journal, proven writes, `benchJobs`, `rows` metric, `memoryLimitMb` and the phone menu option in
  `@softure-ai/testing/bench` (#2084). Released with the next `@softure-ai/testing` version.
