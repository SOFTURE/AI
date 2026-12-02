---
change_id: charts-hour-ticks-1612
verdict: approved
---

# Implementation review

Reviewed the branch against plan.md (master 07cf64a).

- Phase 1 (cb61aed): `DateTickUnit` has `hour`; candidates 1, 2, 3, 6 and 12 hours compete under the unchanged rule.
  `buildHourTicks` walks real hours from `start`, snaps forward to the whole local hour (`getZonedHour`) and keeps
  hours of the day that are multiples of the step. Eight tests were red before the change: 24 hours in Warsaw give
  `00:00, 06:00, 12:00, 18:00`; the March gap has no 02:00 tick and two-hour ticks stay on even hours; the October
  repeat has two 02:00 ticks; Kolkata (+05:30) ticks on its whole hours; a start between hours begins at the next
  hour; a week stays on days; `formatDateTick(…, "hour")` is `00:00` in `pl-PL` and `6:00 PM` in `en-US`. The old
  "no boundary" case now uses a span with no whole hour; every earlier day, month and year test passes unchanged.
- Phase 2 (9b34d4f): `LineChart` passes a `sublabel` on hour axes only (the day under edges and local midnights,
  empty otherwise); the default readout and table date adds `timeStyle: "short"` on hour axes only; a series `tone`
  replaces its slot on the line, legend swatch and cursor value. Four tests were red before: hour labels with dated
  edges, a dated midnight on a two-day span, the time in the table, tone classes and no slot class. The existing
  month-axis tests (labels, table dates, paths) pass unchanged.
- Phase 3 (89e544e): README (Date ticks, LineChart, Limitations) and CHANGELOG `## Unreleased`, including the note
  that `DateTickUnit` widened.
- Gates: `vitest foundation/charts` 292 passed; `npm run typecheck` and ESLint clean (pre-commit); `npm run lint`
  (incl. `lint:language --all`) exit 0; `npm run build` exit 0.

Verdict: approved.
