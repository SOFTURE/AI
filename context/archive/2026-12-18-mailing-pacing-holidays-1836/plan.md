# Plan: mailing-pacing-holidays-1836

## Approach
- `pacing.holidays: string[]` (default `[]`, each a real `YYYY-MM-DD` day, local to `pacing.timeZone`, at most 1,000).
- `pacing.ts`: `getDayOff({ moment, window, holidays })` answers `"weekday"` (the weekday is not in `window.days`),
  `"holiday"` or `null`; `getDueCount` takes `holidays` and answers 0 on a day off.
- `getOutreachBudget` gains `dayOff: "weekday" | "holiday" | null`; on a day off `dayCap` is 0.
- Admin page: on a day off the budget line reads `admin.mailboxes.dayOff` with the reason.

## Decisions (auto)
- D1 No `skipDates`: a one-off day off is one more date in `holidays`; one list keeps one mechanism (the issue marks
  it optional).
- D2 A weekend day also answers `dayCap: 0` with `dayOff: "weekday"`, so the budget is consistent for every day off.
- D3 No version bump: the change rides the next mailing release under `## Unreleased`; a parallel mailing change
  (#1837) would otherwise race for the same version.

## Phases
1. **Tests first**: `pacing.test.ts` (holiday gives 0 due inside the window; `getDayOff`), `outreach.test.ts` (a
   holiday inside the window: `dispatchOutreach` sends nothing, budget cap 0 with `dayOff: "holiday"`; the next
   working day sends), `mailboxes.test.ts` or options test (a malformed holiday is refused), admin page line.
2. **Implementation**: options, pacing, dispatcher budget, panel copy.
3. README (Pacing), CHANGELOG `## Unreleased`.

## Done when
- New tests red before and green after; mailing suite, typecheck, lint (with the language gate), build and CI green.

## Progress
- [x] Phases 1-3: tests first (10 cases red before the source change: `pacing.test.ts`, `outreach.test.ts`,
  `mailboxes.test.ts`, `admin-page.test.tsx`), then `pacing.holidays`, `getDayOff`, `getDueCount({ holidays })`,
  `OutreachBudget.dayOff`, the admin page's `dayOff` line, README (Pacing, Dispatch), CHANGELOG `## Unreleased`.
- Gates: `npx vitest run modules/mailing` 41 files, 948 tests passed; `npm run typecheck` exit 0; ESLint on
  `modules/mailing/src` and `tests` clean; `npm run lint:language` exit 0; `npm run build` exit 0;
  `tests/repo` 37 of 38 files passed, `deploy-workflows.test.ts` cannot load here (no `ssh-keygen` in the container),
  CI runs it.
