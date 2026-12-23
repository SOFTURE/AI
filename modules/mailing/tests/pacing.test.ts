// Pacing: the local moment, the warm-up cap, the day's slots and how many messages are due now.
import { countDaysBetween, getDayCap, getDayOff, getDueCount, getLocalMoment, getSendSlots, type SendWindow } from "@softure-ai/mailing";
import { describe, expect, it } from "vitest";

const WINDOW: SendWindow = { start: "08:00", end: "13:00", days: [1, 2, 3, 4] };
const WARMUP = [
  { untilDay: 3, cap: 5 },
  { untilDay: 7, cap: 10 },
  { untilDay: 14, cap: 20 },
];

describe("getLocalMoment", () => {
  it("reads the local date, ISO weekday and minute in the time zone", () => {
    // 2026-12-16 is a Wednesday; Warsaw is UTC+1 in winter.
    expect(getLocalMoment(new Date("2026-12-16T07:30:00Z"), "Europe/Warsaw")).toEqual({ date: "2026-12-16", weekday: 3, minute: 8 * 60 + 30 });
  });

  it("moves to the next local date before UTC does", () => {
    expect(getLocalMoment(new Date("2026-12-20T23:30:00Z"), "Europe/Warsaw")).toEqual({ date: "2026-12-21", weekday: 1, minute: 30 });
  });

  it("follows the summer offset on a DST day", () => {
    // 2026-03-29: Warsaw moves from UTC+1 to UTC+2 at 01:00 UTC.
    expect(getLocalMoment(new Date("2026-03-29T06:00:00Z"), "Europe/Warsaw")).toEqual({ date: "2026-03-29", weekday: 7, minute: 8 * 60 });
  });
});

describe("getDayCap", () => {
  it("uses the first warm-up step still ahead", () => {
    expect(getDayCap({ dailyCap: 30, warmup: WARMUP, daysSinceFirstSend: null })).toBe(5);
    expect(getDayCap({ dailyCap: 30, warmup: WARMUP, daysSinceFirstSend: 2 })).toBe(5);
    expect(getDayCap({ dailyCap: 30, warmup: WARMUP, daysSinceFirstSend: 3 })).toBe(10);
    expect(getDayCap({ dailyCap: 30, warmup: WARMUP, daysSinceFirstSend: 13 })).toBe(20);
  });

  it("uses the daily cap once the warm-up is over or empty", () => {
    expect(getDayCap({ dailyCap: 30, warmup: WARMUP, daysSinceFirstSend: 14 })).toBe(30);
    expect(getDayCap({ dailyCap: 30, warmup: [], daysSinceFirstSend: null })).toBe(30);
  });

  it("never exceeds the daily cap", () => {
    expect(getDayCap({ dailyCap: 4, warmup: WARMUP, daysSinceFirstSend: 0 })).toBe(4);
  });
});

describe("countDaysBetween", () => {
  it("counts whole local days, across a DST change", () => {
    expect(countDaysBetween("2026-03-28", "2026-03-30")).toBe(2);
    expect(countDaysBetween("2026-12-16", "2026-12-16")).toBe(0);
  });
});

describe("getSendSlots", () => {
  const input = { mailboxId: "sales", date: "2026-12-16", count: 30, windowMinutes: 300, minGapMinutes: 3 };

  it("gives the same slots for the same mailbox and day", () => {
    expect(getSendSlots(input)).toEqual(getSendSlots(input));
  });

  it("gives other slots on another day and for another mailbox", () => {
    expect(getSendSlots({ ...input, date: "2026-12-17" })).not.toEqual(getSendSlots(input));
    expect(getSendSlots({ ...input, mailboxId: "support" })).not.toEqual(getSendSlots(input));
  });

  it("keeps every slot inside the window, ascending and at least the gap apart", () => {
    for (const date of ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17"]) {
      const slots = getSendSlots({ ...input, date });
      expect(slots).toHaveLength(30);
      expect(slots[0]).toBeGreaterThanOrEqual(0);
      expect(slots.at(-1)).toBeLessThan(300);
      for (let index = 1; index < slots.length; index += 1) {
        expect((slots[index] ?? 0) - (slots[index - 1] ?? 0)).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it("holds only as many slots as the window fits at that gap", () => {
    expect(getSendSlots({ ...input, count: 500, windowMinutes: 21, minGapMinutes: 10 })).toEqual([0, 10, 20]);
  });

  it("is empty for no messages or no window", () => {
    expect(getSendSlots({ ...input, count: 0 })).toEqual([]);
    expect(getSendSlots({ ...input, windowMinutes: 0 })).toEqual([]);
  });
});

describe("getDueCount", () => {
  const base = { mailboxId: "sales", window: WINDOW, holidays: [] as string[], dayCap: 10, minGapMinutes: 3, usedToday: 0 };
  const slots = getSendSlots({ mailboxId: "sales", date: "2026-12-16", count: 10, windowMinutes: 300, minGapMinutes: 3 });

  it("is 0 before the window opens, at its end and on days off", () => {
    expect(getDueCount({ ...base, moment: { date: "2026-12-16", weekday: 3, minute: 7 * 60 + 59 } })).toBe(0);
    expect(getDueCount({ ...base, moment: { date: "2026-12-16", weekday: 3, minute: 13 * 60 } })).toBe(0);
    expect(getDueCount({ ...base, moment: { date: "2026-12-18", weekday: 5, minute: 10 * 60 } })).toBe(0);
  });

  it("counts the slots that passed, less what the day used", () => {
    const minute = 8 * 60 + (slots[3] ?? 0);
    expect(getDueCount({ ...base, moment: { date: "2026-12-16", weekday: 3, minute } })).toBe(4);
    expect(getDueCount({ ...base, usedToday: 3, moment: { date: "2026-12-16", weekday: 3, minute } })).toBe(1);
    expect(getDueCount({ ...base, usedToday: 9, moment: { date: "2026-12-16", weekday: 3, minute } })).toBe(0);
  });

  it("is 0 all day on a holiday inside the window, and counts as usual the next working day", () => {
    const holidays = ["2026-12-16"];
    expect(getDueCount({ ...base, holidays, moment: { date: "2026-12-16", weekday: 3, minute: 12 * 60 + 59 } })).toBe(0);
    expect(getDueCount({ ...base, holidays, moment: { date: "2026-12-17", weekday: 4, minute: 12 * 60 + 59 } })).toBe(10);
  });

  it("is 0 until minGapMinutes passed since the mailbox's last send, however many slots passed (issue #2008)", () => {
    const moment = { date: "2026-12-16", weekday: 3, minute: 12 * 60 + 59 };
    expect(getDueCount({ ...base, moment, minutesSinceLastSend: 0 })).toBe(0);
    expect(getDueCount({ ...base, moment, minutesSinceLastSend: 2 })).toBe(0);
    expect(getDueCount({ ...base, moment, minutesSinceLastSend: 3 })).toBe(10);
    expect(getDueCount({ ...base, moment, minutesSinceLastSend: null })).toBe(10);
    expect(getDueCount({ ...base, minGapMinutes: 0, moment, minutesSinceLastSend: 0 })).toBe(10);
  });

  it("lets the whole cap out by the last minute of the window", () => {
    expect(getDueCount({ ...base, moment: { date: "2026-12-16", weekday: 3, minute: 12 * 60 + 59 } })).toBe(10);
  });
});

describe("getDayOff", () => {
  it("names a weekday outside the window, then a holiday, else null", () => {
    const holidays = ["2026-12-16", "2026-12-19"];
    expect(getDayOff({ window: WINDOW, holidays, moment: { date: "2026-12-16", weekday: 3, minute: 600 } })).toBe("holiday");
    expect(getDayOff({ window: WINDOW, holidays, moment: { date: "2026-12-19", weekday: 6, minute: 600 } })).toBe("weekday");
    expect(getDayOff({ window: WINDOW, holidays, moment: { date: "2026-12-18", weekday: 5, minute: 600 } })).toBe("weekday");
    expect(getDayOff({ window: WINDOW, holidays, moment: { date: "2026-12-17", weekday: 4, minute: 600 } })).toBeNull();
    expect(getDayOff({ window: WINDOW, holidays: [], moment: { date: "2026-12-16", weekday: 3, minute: 600 } })).toBeNull();
  });
});
