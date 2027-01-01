// The zod schema of a calendar period, in a module of its own: the period helpers stay free of zod, so a client
// bundle that only compares periods does not carry the schema library (issue 2177).
import { z } from "zod";
import { calendarDaySchema } from "./calendar-day-schema.js";
import { isCalendarDay } from "./calendar-day.js";

/** A `CalendarPeriod` in tool and form input: two calendar days, `to` refused (path `["to"]`) when it comes first. */
export const calendarPeriodSchema = z
  .object({ from: calendarDaySchema, to: calendarDaySchema })
  // A malformed end already has its own issue, and zod still runs the refinement then: skip it, so the
  // order is checked only between two real days.
  .refine((period) => !isCalendarDay(period.from) || !isCalendarDay(period.to) || period.from <= period.to, {
    message: "must not come before from",
    path: ["to"],
  });
