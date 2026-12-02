---
change_id: charts-hour-ticks-1612
title: "charts: hour ticks for short time spans in dateTicks and LineChart (issue #1612)"
status: archived
archived_at: 2026-12-02
roadmap_item: null
issue: 1612
branch: claude/project-thread-rmccdv
created: 2026-12-02
updated: 2026-12-02
---

## Intent

Close [issue #1612](https://github.com/SOFTURE/AI/issues/1612): `dateTicks` offers only day, month and year ticks,
so a `LineChart` of the last 24 hours (one point per hour) gets a single date label and an app has to rebuild the
chart from primitives to label hours.

## Context

Labels: `enhancement`, `pkg: charts`. Package: `foundation/charts` 0.5.1 (on npm). No workspace package depends on
it with a version range (only the example app, through `file:`).

## Scope

- `dateTicks` gains the unit `hour` (steps 1, 2, 3, 6, 12) on whole local hours in the given IANA zone, aligned to
  the hour of the day, chosen by the existing "closest to the target" rule; a 7-day span stays on days.
- `formatDateTick` formats the hour unit as a time (`06:00`, the locale's hour cycle).
- `LineChart` labels hour axes by itself: hours on the ticks, the date under the edge labels and under local
  midnights; its default readout and table date include the time when the axis unit is hours.
- `LineChart` series take an optional `tone` (a `ChartTone`) used when given instead of the palette slot.
- README and CHANGELOG (`## Unreleased`).

## Constraints

- Spans whose ticks were days, months or years keep the same ticks unless an hour step is strictly closer to the
  target (only spans under about 11 days can change).
- No date library; calendar arithmetic stays on `Intl`.

## Notes

- Framing: skipped. The issue names the gap, the code path, the proposal and the acceptance.
- Delivered by cb61aed (hour ticks), 9b34d4f (LineChart) and 89e544e (docs); merged through the pull request that
  closes #1612.

## Done

- `@softure-ai/charts`: `dateTicks` has hour ticks (1, 2, 3, 6, 12 hours on whole local hours, DST-safe),
  `formatDateTick` labels them as the locale's short time, `LineChart` labels short spans in hours with dated edges
  and midnights and shows the time in its default readout, and `LineChartSeries.tone` colours a series by meaning.
  README and CHANGELOG `## Unreleased`. Released as a minor (0.6.0).
