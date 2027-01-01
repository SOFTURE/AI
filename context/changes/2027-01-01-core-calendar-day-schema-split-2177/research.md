# Research: core-calendar-day-schema-split-2177

## Where zod enters
- `src/calendar-day.ts`: `import { z } from "zod"` and `calendarDaySchema = z.string().refine(isCalendarDay, ...)` at
  module level, next to `toCalendarDay`, `getCalendarDay`, `isCalendarDay` and the day arithmetic.
- `src/calendar-period.ts`: `calendarPeriodSchema` (zod object over `calendarDaySchema`) next to `isDayInPeriod`,
  `doPeriodsOverlap`, `countPeriodDays`; it imports `calendarDaySchema` from `calendar-day.ts`.
- `src/local-date-time.ts`: `localDateTimeSchema` next to `isLocalDateTime` and `getLocalDay`; `LocalDateTime` uses
  `z.$brand` as a type only.
- Reached through the pure helpers too: `format.ts` (`formatCalendarDay`) and `zoned-time.ts` import `isCalendarDay`;
  `zoned-time.ts` imports `isLocalDateTime`. So `formatCalendarDay` or `getZonedInstant` alone also pull zod.
- Other zod users (`config.ts`, `manifest.ts`, `module.ts`, `http-json.ts`) are server-side and not reached by these.

## Measurement (esbuild, browser, `@softure-ai/source` condition, minified)
- `import { toCalendarDay } from "@softure-ai/core"`: 454,893 bytes, 93,891 gzip, nearly all of it zod (classic API).
- The package's `"sideEffects": false` already drops unused modules; the kept call expression is what holds zod.

## Options
- A: `/* @__PURE__ */` annotations on the schema expressions. Fragile: every chained call needs its own annotation,
  bundlers differ, and a later edit silently breaks it.
- B (issue's proposal): schemas in modules of their own (`calendar-day-schema.ts`, `calendar-period-schema.ts`,
  `local-date-time-schema.ts`), re-exported from `index.ts`; the helper modules import zod as a type only.
