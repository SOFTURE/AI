// The working-day calendar: weekends and holidays skipped, the local time kept across DST changes in both
// directions, and the bounds of `days`.
import { addWorkingDays, isWorkingDay, type WorkingDayCalendar } from "@softure-ai/drafts";
import { describe, expect, it } from "vitest";

const WARSAW: WorkingDayCalendar = { timeZone: "Europe/Warsaw", weekend: [0, 6], holidays: ["2026-11-11"] };

describe("isWorkingDay", () => {
  it("is false on the weekend and on a holiday, true otherwise", () => {
    expect(isWorkingDay("2026-10-24", WARSAW)).toBe(false); // Saturday
    expect(isWorkingDay("2026-10-25", WARSAW)).toBe(false); // Sunday
    expect(isWorkingDay("2026-11-11", WARSAW)).toBe(false); // holiday, a Wednesday
    expect(isWorkingDay("2026-10-26", WARSAW)).toBe(true);
  });

  it("follows the calendar's own weekend", () => {
    const fridayOff: WorkingDayCalendar = { timeZone: "Asia/Dubai", weekend: [5, 6], holidays: [] };
    expect(isWorkingDay("2026-10-23", fridayOff)).toBe(false);
    expect(isWorkingDay("2026-10-25", fridayOff)).toBe(true);
  });
});

describe("addWorkingDays", () => {
  it("counts from the next day: 1 working day after a Wednesday is Thursday, same local time", () => {
    // Wednesday 2026-10-21 10:00 in Warsaw (summer time).
    expect(addWorkingDays(new Date("2026-10-21T08:00:00Z"), 1, WARSAW)).toEqual(new Date("2026-10-22T08:00:00Z"));
  });

  it("skips the weekend and keeps 10:00 local across the autumn DST change", () => {
    // Friday 2026-10-23 10:00 CEST; the clocks go back on Sunday 2026-10-25; Wednesday 10:00 CET is 09:00 UTC.
    expect(addWorkingDays(new Date("2026-10-23T08:00:00Z"), 3, WARSAW)).toEqual(new Date("2026-10-28T09:00:00Z"));
  });

  it("starts counting on Monday when asked on a weekend", () => {
    // Saturday 2026-10-24 18:30 CEST; Monday is the first working day.
    expect(addWorkingDays(new Date("2026-10-24T16:30:00Z"), 1, WARSAW)).toEqual(new Date("2026-10-26T17:30:00Z"));
  });

  it("skips a holiday", () => {
    // Tuesday 2026-11-10 10:00 CET; Wednesday 11 November is off.
    expect(addWorkingDays(new Date("2026-11-10T09:00:00Z"), 1, WARSAW)).toEqual(new Date("2026-11-12T09:00:00Z"));
  });

  it("moves a local time the spring DST change skips forward by the gap", () => {
    // Saturday 2026-03-28 02:30 CET, every day a working day; on Sunday 02:30 does not exist and becomes 03:30 CEST.
    const everyDay: WorkingDayCalendar = { timeZone: "Europe/Warsaw", weekend: [], holidays: [] };
    expect(addWorkingDays(new Date("2026-03-28T01:30:00Z"), 1, everyDay)).toEqual(new Date("2026-03-29T01:30:00Z"));
  });

  it("refuses days that are not a whole number from 1 to 260", () => {
    for (const days of [0, -1, 1.5, 261, Number.NaN]) {
      expect(() => addWorkingDays(new Date("2026-10-21T08:00:00Z"), days, WARSAW)).toThrow(RangeError);
    }
  });
});
