---
change_id: core-calendar-day-schema-split-2177
title: "core: the calendar-day helpers carry no zod in a client bundle; the schemas live in modules of their own (issue #2177)"
status: archived
roadmap_item: null
issue: 2177
branch: claude/project-thread-8hci6q
created: 2027-01-01
updated: 2027-01-01
archived_at: 2027-01-01
---

## Intent
A client component that imports only `toCalendarDay` from `@softure-ai/core` carries the whole of zod (about 100 KB in
an adopting app's route), because `calendar-day.ts` builds `calendarDaySchema` at load time next to the pure helpers.
After this change the pure calendar-day, period, local date-time, zoned-time and calendar-format helpers bundle with no
zod; the three schemas move to modules of their own and stay exported from the same entry under the same names. A
bundle test guards it. Closes #2177.

## Context
- Issue #2177 (`enhancement`, `pkg: core`), measured on core 0.2.14 in an adopting app (Next.js, Turbopack).
- The package already declares `"sideEffects": false`, so untouched modules drop out; a module that is used keeps its
  top-level `z.string().refine(...)` call, and with it zod.
- Prior art: `modules/jobs/tests/react-bundle.test.ts` (esbuild bundle guard over zod).

## Constraints
- Public API unchanged: every name keeps its export from `@softure-ai/core`, with the same type.
- No new dependency; esbuild is already a root devDependency.
- Patch release (0.2.15): dependents use `^0.2.x`.

## Notes
- `frame` skipped: the issue states the problem, the measurement, the proposal and the acceptance.

## Done
- The calendar-day, period, local date-time, zoned-time and calendar-format helpers bundle with no zod; the three
  schemas live in modules of their own under the same exports. `import { toCalendarDay }`: 93,891 to 388 bytes gzip.
- Release: `@softure-ai/core` 0.2.15 (patch) after the merge.
