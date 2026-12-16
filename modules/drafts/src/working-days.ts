// A working-day calendar per time zone: "remind me in 3 working days" lands on the same local time of the third
// working day after, skipping the weekend and the calendar's holidays, across DST changes.
import { getWallClock, getZonedInstant, isCalendarDay, isTimeZone } from "@softure-ai/core";
import { z } from "zod";

/** The longest step `addWorkingDays` takes: a year of working days. */
export const MAX_WORKING_DAYS = 260;
/** Days scanned before giving up on a calendar with no working day (every weekday a weekend). */
const MAX_SCANNED_DAYS = 3660;

export const workingDayCalendarSchema = z.strictObject({
  /** The IANA time zone the days are counted in; default the app's `timezone`. */
  timeZone: z.string().refine(isTimeZone, "must be an IANA time zone, e.g. Europe/Warsaw or UTC").optional(),
  /** Weekdays that are not working days, 0 = Sunday to 6 = Saturday; default Saturday and Sunday. */
  weekend: z
    .array(z.number().int().min(0).max(6))
    .max(6, "must leave at least one working weekday")
    .default([0, 6]),
  /** Days off besides the weekend, `YYYY-MM-DD` in the calendar's time zone (public holidays). */
  holidays: z.array(z.string().refine(isCalendarDay, "must be a YYYY-MM-DD day")).default([]),
});

export type WorkingDayCalendarInput = z.input<typeof workingDayCalendarSchema>;

/** A calendar ready to count on: its time zone resolved. */
export interface WorkingDayCalendar {
  readonly timeZone: string;
  readonly weekend: readonly number[];
  readonly holidays: readonly string[];
}

/** True when `day` (`YYYY-MM-DD`) is a working day of `calendar`. */
export function isWorkingDay(day: string, calendar: WorkingDayCalendar): boolean {
  const [year, month, date] = day.split("-").map(Number);
  const weekday = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, date ?? 1)).getUTCDay();
  return !calendar.weekend.includes(weekday) && !calendar.holidays.includes(day);
}

/**
 * The instant `days` working days after `from`, at the same local time of day in the calendar's time zone. Days are
 * counted from the day after `from`, whatever `from` is, so 3 working days from a Friday is the Wednesday after.
 * A local time a DST change skips moves forward by the gap (`getZonedInstant`). Throws a `RangeError` for `days`
 * that is not a whole number from 1 to 260.
 */
export function addWorkingDays(from: Date, days: number, calendar: WorkingDayCalendar): Date {
  if (!Number.isInteger(days) || days < 1 || days > MAX_WORKING_DAYS) {
    throw new RangeError(`addWorkingDays: days must be a whole number from 1 to ${MAX_WORKING_DAYS}, got ${days}`);
  }
  const start = getWallClock(from, calendar.timeZone);
  let remaining = days;
  for (let offset = 1; offset <= MAX_SCANNED_DAYS; offset += 1) {
    // Calendar arithmetic on the local date, not 24-hour steps: a day a DST change shortens has 23 hours.
    const date = new Date(Date.UTC(start.year, start.month - 1, start.day + offset));
    if (!isWorkingDay(toDay(date), calendar)) continue;
    remaining -= 1;
    if (remaining === 0) {
      const wallClock = { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate(), hour: start.hour, minute: start.minute };
      return getZonedInstant(wallClock, calendar.timeZone);
    }
  }
  // The schema keeps a working weekday; only holidays covering ten years could end here.
  throw new RangeError("addWorkingDays: the calendar has no working day in ten years");
}

function toDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}
