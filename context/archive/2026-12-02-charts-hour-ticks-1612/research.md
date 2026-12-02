---
change_id: charts-hour-ticks-1612
---

# Research

## Facts

- `foundation/charts/src/scale/date-ticks.ts`: `CANDIDATES` holds day (1, 2, 7, 14), month (1, 2, 3, 6) and year
  steps; each candidate's ticks are built from calendar indexes and `getZonedMidnight`; a candidate whose estimated
  count is above `4 * target + 2` is skipped; the count closest to the target wins, a tie to the larger step.
- `src/scale/time-zone.ts` reads an instant's wall clock in a zone through a cached `Intl.DateTimeFormat`
  (`getWallClock`, private) and has no hour helpers.
- `src/svg/line-chart.tsx`: `dateTicks(start, end, dateTickTarget = 5)`, then `timeAxisTicks` with `ends`, so the
  start and end are labelled at the edges with the same unit. Without ticks, only the start gets a day label. The
  default readout and table date is `dateStyle: "medium"`. Series colours are `seriesSlot(index)` only.
- `src/svg/axis-ticks.ts`: `timeAxisTicks` takes a `sublabel(date)` (a second row) and `TimeAxis` renders it.
- `SeriesLine`, `LegendSwatch` and the cursor values already take a `tone` (`ChartTone`).
- README "Limitations": "Ticks below a day (hours, minutes) are not supported."

## Options

1. Hour candidates in the same candidate list, ticks on whole local hours aligned to the hour of the day
   (`hour % step === 0`), built by walking real hours from the first whole local hour at or after `start` and
   reading each instant's wall clock. Across DST a skipped hour simply has no tick, a repeated hour gets two.
2. Hour ticks aligned to elapsed hours from the first tick: steady spacing across DST, but labels like `01:00, 07:00`
   instead of `00:00, 06:00`. Rejected: the issue asks for whole, readable hours.

For the labels of a multi-day hour axis (two days with 12-hour steps), the time alone (`00:00, 12:00, 00:00`) loses
the day. `TimeAxis` already has a second row: the date under the edges and under local midnights keeps the day
readable without changing `formatDateTick`'s contract (one unit, one format).
