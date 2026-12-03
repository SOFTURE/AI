---
change_id: jobs-manual-schedule-1642
title: "jobs: a schedule that runs only on demand (issue #1642)"
status: archived
roadmap_item: null
issue: 1642
branch: claude/project-thread-wmprr0
created: 2026-12-03
updated: 2026-12-03
archived_at: 2026-12-03
---

## Intent
An app can keep a schedule's "Run now" (`runScheduleNow`, the panel's **Run now**) while switching its periodic runs
off: `schedules.<queue>: { manual: true }` never runs on its own, not even when the worker starts. Issue #1642
(`pkg: jobs`).

## Context
jobs 0.1.15: every schedule has periods (`every` from `1m` to `7d`, or `at` slots), and the first is due when a worker
starts. `runScheduleNow` refuses a queue without an entry in `schedules` (`jobs.not_a_schedule`). An adopting app's
e2e servers need the scan button without the 30-minute scan, because a scheduled run in the middle of a test writes
rows the test did not ask for; the nearest option, `every: "7d"`, still runs at start.

## Scope
- `schedules.<queue>.manual: true`: exactly one of `every`, `at`, `manual`; `timeZone`, `daysOfWeek` and `daysOfMonth`
  are refused with it. New exported type `ManualScheduleOptions`.
- The worker, the Workers tick and `runDueJobs` / `enqueueDueSchedules` never enqueue an on-demand schedule.
- `runScheduleNow` works as for any schedule (same payload, dedup keys, join and follow-up rules, origin).
- `getQueueStats`: `schedule.everySeconds` is `null` for an on-demand schedule and it is never late; successes,
  failures and `lastEnqueuedAt` (when the latest on-demand run was enqueued) are recorded, so `isFailing` and
  `onScheduleStateChanged` work.
- The panel shows "Runs only on demand" and keeps **Run now**.
- Tests, README, CHANGELOG `Unreleased`.
- Out of scope: switching a periodic schedule off at runtime (an app picks the option per environment in its config).

## Decisions (auto)
- Recorded in `plan.md`.

## Notes
- frame skipped: the issue names the gap and the option it wants.
- Archived 2026-12-03: `schedules.<queue>: { manual: true }` runs only through `runScheduleNow`, with tests, README
  and CHANGELOG.

## Done
On-demand schedules in `@softure-ai/jobs`: `schedules.<queue>: { manual: true }` (optional `payload`) is never enqueued
by a worker, a Workers tick or `runDueJobs`, not even at start; `runScheduleNow` and the panel's **Run now** run it by
the same join and follow-up rules and dedup keys as any schedule. `getQueueStats` reports `everySeconds: null`, never
late, `lastEnqueuedAt` as the latest run now; successes and failures are recorded and reach `onScheduleStateChanged`.
The panel says "Runs only on demand". New type `ManualScheduleOptions`. Tests, README, CHANGELOG `Unreleased`.
