# Plan: core-calendar-day-schema-split-2177

## Approach
- Option B. `calendar-day-schema.ts` holds `calendarDaySchema`; `calendar-period-schema.ts` holds
  `calendarPeriodSchema`; `local-date-time-schema.ts` holds `localDateTimeSchema`. `calendar-day.ts`,
  `calendar-period.ts` and `local-date-time.ts` keep only the helpers (`local-date-time.ts` imports `z` as a type for
  the brand). `index.ts` exports the same names from the new modules.
- Guard: `tests/calendar-day-bundle-2177.test.ts` bundles the package entry with esbuild for each group of pure
  helpers and asserts no file of zod contributes code; each schema alone still brings zod (the test sees zod at all).
- CHANGELOG `## Unreleased` entry; release as patch 0.2.15 after the merge.

## Decisions (auto)
- D1 Split all three schemas, not only `calendarDaySchema`: periods, local date-times, zoned time and
  `formatCalendarDay` reach the same modules, and a client screen uses them the same way.
- D2 Modules, not `@__PURE__` annotations (research, option A).
- D3 Patch 0.2.15: no API change, dependents on `^0.2.x`.

## Phase 1: schemas in modules of their own
- Red: the bundle test fails on 0.2.14 (7 of 10: zod in every pure-helper bundle).
- Then the three schema modules, the helper modules without zod values, `index.ts`, CHANGELOG.
- Done when: core tests (incl. the bundle test), typecheck, lint (incl. language gate), build green.

## Risks and rollback
- A deep import of `dist/calendar-day.js` for `calendarDaySchema` would break; `exports` exposes only the entries, so
  no app can do that. Rollback: revert the PR.

## Progress
- [x] Phase 1 (4771670): red first (`tests/calendar-day-bundle-2177.test.ts`: 7 of 10 failed on 0.2.14, zod in every
  pure-helper bundle), then `calendar-day-schema.ts`, `calendar-period-schema.ts`, `local-date-time-schema.ts`, the
  helper modules without zod values, `index.ts`, CHANGELOG. `import { toCalendarDay }` bundle (esbuild, browser,
  minified): 454,893 to 551 bytes, 93,891 to 388 gzip. `dist/calendar-day.js`, `calendar-period.js`,
  `local-date-time.js` contain no `zod`. Gates: core 672 tests passed (39 files), typecheck, ESLint (zero warnings),
  language gate, build green.
