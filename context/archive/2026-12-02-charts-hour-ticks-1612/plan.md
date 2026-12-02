---
change_id: charts-hour-ticks-1612
status: archived
---

# Plan: hour ticks for short time spans (issue #1612)

Input: change.md, research.md. Complexity: small (one package, docs).

## Phase 1: hour ticks and labels (TDD)

Files: `foundation/charts/src/scale/date-ticks.ts`, `src/scale/time-zone.ts`, `src/scale/date-ticks.test.ts`.

- Red tests first (oracle written by hand): 24 hours in Warsaw with target 4 gives `00:00, 06:00, 12:00, 18:00`
  local; across the March and October DST changes the ticks stay on whole local hours (a missing 02:00 has no tick,
  a repeated 02:00 has two with step 1); a half-hour zone (Asia/Kolkata) ticks on its own whole hours; a 7-day span
  stays on days; `formatDateTick(…, "hour")` gives `06:00` in `pl-PL` and `6:00 AM` in `en-US`.
- `DateTickUnit` gains `"hour"`; candidates `[1, 2, 3, 6, 12]` hours. `time-zone.ts` exports
  `getZonedHour(instant, timeZone)` (the wall clock's hour and whether it is a whole hour). Hour ticks: from the
  start rounded down to the whole minute, walk real hours from the first whole local hour; re-snap to the whole
  local hour when an offset change is not a whole hour; keep `hour % step === 0`.
- Label: `{ timeStyle: "short" }` (the locale's own hour cycle: `06:00` in `pl-PL`, `6:00 AM` in `en-US`).

## Phase 2: LineChart

Files: `src/svg/line-chart.tsx`, `tests/line-chart.test.tsx`.

- Red tests: 24 hourly points get several hour labels, the edges carry the date as their second row; the default
  readout and table include the time on an hour axis and stay dates on a day axis; a series `tone` colours its line,
  legend swatch and cursor dot with the tone instead of the slot.
- With the unit `hour`, `timeAxisTicks` gets `sublabel`: the medium date for the edges and local midnights, empty
  otherwise. The default `formatDate` becomes `dateStyle: "medium", timeStyle: "short"` on an hour axis.
- `LineChartSeries.tone?: ChartTone`: given, the series uses the tone instead of `seriesSlot(index)`.

## Phase 3: docs

charts README (Date ticks, LineChart, Limitations) and `CHANGELOG.md` `## Unreleased`.

## Decisions (auto)

- Option 1 of the research: whole local hours aligned to the hour of the day.
- Midnights and edges of an hour axis get the date as a second row; `formatDateTick` stays one format per unit.
- The optional `tone` per series is included: the primitives support it, so it is a small, contained addition.
- Release: minor (0.6.0); no workspace package has a version range on charts.

## Progress

- [x] Phase 1: hour ticks and labels (cb61aed)
- [x] Phase 2: LineChart (9b34d4f)
- [x] Phase 3: docs (89e544e)
- [x] Implementation review
