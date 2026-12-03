# Plan: jobs-manual-schedule-1642

## Approach
- `options.ts`: `manual: z.literal(true).optional()` in `scheduleSchema`; the refinement wants exactly one of
  `every`, `at`, `manual` ("set exactly one of every, at or manual"), and refuses `timeZone`, `daysOfWeek`,
  `daysOfMonth` with `manual` ("applies to at only"). Transform to `ManualScheduleOptions { manual: true; payload }`;
  export the type from the package root.
- `schedules.ts`:
  - `getScheduleSlot` returns `Date | null`: null for an on-demand schedule. `enqueueDueSchedules` and
    `enqueueRoundSchedules` skip null; `enqueueScheduledRun` refuses an on-demand schedule (throws, a bug).
  - `runScheduleNow`: after a new (not joined) enqueue of an on-demand schedule, upsert its `jobs.schedules` row with
    `last_slot_at` = now, in the same transaction as the enqueue.
  - `ScheduleState.everySeconds: number | null`; `getLateness` gives `{ everySeconds: null, isLate: false }` for an
    on-demand schedule.
- `panel-rows.ts` + `messages/en.ts`: `queues.manual` "Runs only on demand"; no "No worker has run this schedule yet"
  line for it.
- README (options table, Schedules section, `getQueueStats`), CHANGELOG `## Unreleased`.

## Phases
### Phase 1: on-demand schedules (TDD)
- Tests first (red): options accept `{ manual: true }` (with a payload) and refuse it with `every`, `at`, `timeZone`,
  filters, and `manual: false`; `getScheduleSlot` of it is null; `enqueueDueSchedules`, `runDueJobs` and the worker
  never enqueue it (with a periodic one beside it that is enqueued); `runScheduleNow` enqueues with its payload,
  joins a pending run, queues a follow-up behind a running one; `getQueueStats` reports `everySeconds: null`,
  `isLate: false`, `lastEnqueuedAt` after a run now, success and failure recorded, `isFailing`; the health hook
  reports `failing` then `healthy`; the panel row says "Runs only on demand" and is scheduled.
- Code, README, CHANGELOG.
- Done when: `npx vitest run modules/jobs tests/repo` passes; typecheck, lint (incl. language gate), build pass.

## Decisions (auto)
- Option 1 of the research, named `manual` as the issue proposes.
- `getScheduleSlot` returns null rather than taking a narrower type: one call site per caller, and the type tells
  callers there may be no slot.
- `everySeconds: null` rather than `0` or `Infinity`: "no period" without a number a dashboard could divide by.
- The row of an on-demand schedule is created by `runScheduleNow`, in the transaction of the enqueue, with
  `last_slot_at` = the enqueue time; periodic schedules keep their rows as before.
- `getScheduleSlot` keeps a `Date` overload for period and local-time schedules, so callers that pass one compile
  unchanged; only a `JobScheduleOptions` argument gets `Date | null`.
- Patch release (0.1.16): dependants pin `^0.1.x`, and nothing that worked before changes; `ScheduleState.everySeconds`
  and `getScheduleSlot` widen to `null` only for the new kind (no package in the repository reads them).

## Progress
- [x] Phase 1: on-demand schedules (TDD) (c60aef0; red first: `npx vitest run modules/jobs/tests/manual-schedules.test.ts`
  17 of 17 failed with `manual` refused by the options; after: `npx vitest run modules/jobs tests/repo` 61 files, 1372
  passed, 81 skipped (deploy-workflows needed `openssh-client` in the container; then 319 passed); `npm run
  typecheck`, ESLint, `npm run lint:language` and `npm run build` pass)
