// The zod schema of a calendar day, in a module of its own: the calendar-day helpers stay free of zod, so a client
// bundle that only prints or counts days does not carry the schema library (issue 2177).
import { z } from "zod";
import { isCalendarDay } from "./calendar-day.js";

/** A `YYYY-MM-DD` calendar day in tool and form input: `isCalendarDay` as a zod schema. */
export const calendarDaySchema = z.string().refine(isCalendarDay, "must be a YYYY-MM-DD calendar day, e.g. 2026-10-04");
