# Research: jobs-manual-schedule-1642

## Current state
- `modules/jobs/src/options.ts`: `scheduleSchema` is a strict object with `every` or `at` (exactly one, refined),
  transformed into `PeriodScheduleOptions | LocalTimeScheduleOptions`; `JobScheduleOptions` is that union.
- `modules/jobs/src/server/schedules.ts`:
  - `getScheduleSlot(schedule, now)` gives the slot of a period or local-time schedule; `enqueueDueSchedules` and
    `round.ts` `enqueueRoundSchedules` (the Node worker loop and the Workers tick) call it for every name from
    `getScheduleNames` and then `enqueueScheduledRun`, which upserts `jobs.schedules` (`last_slot_at` NOT NULL,
    conditional on a later slot) and enqueues the run.
  - `runScheduleNow` refuses a queue not in `schedules`; otherwise it joins or queues by the two dedup keys. It does
    not touch `jobs.schedules`.
  - `recordScheduleSuccess` / `recordScheduleFailure` only update an existing row; `getScheduleStates` computes
    `everySeconds` and `isLate` with `getLateness` (per kind) and reads the row (none means late, never enqueued).
  - `hooks.ts` `checkScheduleStates` reports transitions only for schedules with a row.
- `modules/jobs/src/next/panel-rows.ts`: a scheduled queue's details say `every` or `at`, and "No worker has run this
  schedule yet" while `lastEnqueuedAt` is null; **Run now** shows for `isScheduled` queues.
- `getScheduleSlot` and `ScheduleState` are public (`@softure-ai/jobs/server`); no package in the repository reads
  `everySeconds` or calls `getScheduleSlot` outside jobs.
- Dependants pin `@softure-ai/jobs` with `^0.1.x`.

## Findings
- A third kind of schedule needs every `"at" in schedule` / `"every" in schedule` branch to handle it: `getScheduleSlot`,
  `getLateness`, the panel row.
- An on-demand schedule never gets a row from `enqueueScheduledRun`, so its successes and failures would never be
  recorded and its health hook would never fire. `runScheduleNow` must create or touch the row; setting
  `last_slot_at` to the enqueue time keeps the NOT NULL column meaningful (`lastEnqueuedAt`). This must not happen
  for periodic schedules: a `last_slot_at` later than the current slot would block that period's run.
- "Never late" is the only sensible lateness without a period; `everySeconds: null` says "no period" (the issue's
  "reporting no period").

## Options
1. `{ manual: true }` as a third schedule kind (the issue's proposal), handled where the kinds branch.
2. Let `runScheduleNow` accept any queue: loses the schedule's payload, its state in `getQueueStats` and the panel's
   **Run now**.

Recommendation: option 1.
