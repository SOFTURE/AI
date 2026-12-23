// Pacing of a mailbox's one-to-one mail, pure: where "now" falls in the mailbox's local week, how many first mails and
// follow-ups the day allows while the mailbox warms up, and at which minutes of the send window they go out. The slots
// are seeded by the mailbox and the local date, so every run of a day (and every worker) computes the same plan.
import type { SendWindow, WarmupStep } from "./options.js";

/** Where an instant falls in a time zone: the local date (`YYYY-MM-DD`), the ISO weekday and the minute of the day. */
export interface LocalMoment {
  readonly date: string;
  /** 1 (Monday) to 7 (Sunday). */
  readonly weekday: number;
  /** Minutes since local midnight, 0 to 1439. */
  readonly minute: number;
}

const WEEKDAYS: Readonly<Record<string, number>> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

/** The local date, weekday and minute of `at` in `timeZone` (an IANA name). */
export function getLocalMoment(at: Date, timeZone: string): LocalMoment {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);
  const part = (type: Intl.DateTimeFormatPartTypes): string => parts.find((item) => item.type === type)?.value ?? "";
  return {
    date: `${part("year")}-${part("month")}-${part("day")}`,
    weekday: WEEKDAYS[part("weekday")] ?? 0,
    minute: Number(part("hour")) * 60 + Number(part("minute")),
  };
}

/** `HH:MM` as minutes since midnight. */
export function parseClockTime(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
}

/** The length of the send window in minutes. */
export function getWindowMinutes(window: SendWindow): number {
  return parseClockTime(window.end) - parseClockTime(window.start);
}

/**
 * The day's cap: the cap of the first warm-up step whose `untilDay` is still ahead (days counted from the mailbox's
 * first send, 0 on that day), else `dailyCap`. A mailbox that never sent is on day 0. Never above `dailyCap`.
 */
export function getDayCap(input: { readonly dailyCap: number; readonly warmup: readonly WarmupStep[]; readonly daysSinceFirstSend: number | null }): number {
  const day = input.daysSinceFirstSend ?? 0;
  const step = input.warmup.find((candidate) => day < candidate.untilDay);
  return Math.min(step?.cap ?? input.dailyCap, input.dailyCap);
}

/** Whole local days from `fromDate` to `toDate`, both `YYYY-MM-DD`. */
export function countDaysBetween(fromDate: string, toDate: string): number {
  return Math.round((Date.parse(`${toDate}T00:00:00Z`) - Date.parse(`${fromDate}T00:00:00Z`)) / 86_400_000);
}

/** A 32-bit hash of a text (FNV-1a), the seed of a day's plan. */
function hashText(text: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** A seeded generator of numbers in [0, 1) (mulberry32). */
function createRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}

export interface SendSlotsInput {
  readonly mailboxId: string;
  /** The local date, `YYYY-MM-DD`. */
  readonly date: string;
  /** How many slots the day wants. */
  readonly count: number;
  /** The window's length in minutes. */
  readonly windowMinutes: number;
  /** At least this many minutes between two slots. */
  readonly minGapMinutes: number;
}

/**
 * The day's send times, in minutes after the window opens, ascending, at least `minGapMinutes` apart. The same input
 * always gives the same slots. When the window cannot hold `count` slots that far apart, it holds as many as fit.
 */
export function getSendSlots(input: SendSlotsInput): number[] {
  const { windowMinutes, minGapMinutes } = input;
  if (input.count <= 0 || windowMinutes <= 0) return [];
  const fitting = minGapMinutes === 0 ? input.count : Math.floor((windowMinutes - 1) / minGapMinutes) + 1;
  const count = Math.min(input.count, fitting);
  // Place `count` points in the window shrunk by the gaps, then spread them by one gap each: always ascending and apart.
  const free = windowMinutes - (count - 1) * minGapMinutes;
  const random = createRandom(hashText(`${input.mailboxId}:${input.date}`));
  const offsets = Array.from({ length: count }, () => Math.floor(random() * free)).sort((a, b) => a - b);
  return offsets.map((offset, index) => offset + index * minGapMinutes);
}

/** Why a day sends no one-to-one mail: its weekday is outside `window.days`, or it is one of `holidays`. */
export type DayOff = "weekday" | "holiday";

export interface DayOffInput {
  readonly moment: LocalMoment;
  readonly window: SendWindow;
  /** `YYYY-MM-DD` days with no sending, local. */
  readonly holidays: readonly string[];
}

/** Why the moment's local day sends nothing, or `null` on a sending day. */
export function getDayOff(input: DayOffInput): DayOff | null {
  if (!input.window.days.includes(input.moment.weekday)) return "weekday";
  if (input.holidays.includes(input.moment.date)) return "holiday";
  return null;
}

export interface DueCountInput {
  readonly mailboxId: string;
  readonly moment: LocalMoment;
  readonly window: SendWindow;
  /** `YYYY-MM-DD` days with no sending, local. */
  readonly holidays: readonly string[];
  readonly dayCap: number;
  readonly minGapMinutes: number;
  /** Messages already sent (or claimed) on the local date. */
  readonly usedToday: number;
  /** Whole minutes since the mailbox's last send (or live claim) on any day; `null` or absent when it never sent. */
  readonly minutesSinceLastSend?: number | null;
}

/**
 * How many messages may go out now: the day's slots that already passed, less what the day used. 0 on a day off
 * (outside the window's days, or a holiday), outside the window's hours, and until `minGapMinutes` passed since the
 * mailbox's last send: the slots space the plan, the gap spaces the sends, so a backlog of passed slots (messages
 * queued late, a worker that was down) still leaves at the configured pace.
 */
export function getDueCount(input: DueCountInput): number {
  const { moment, window } = input;
  if (input.minutesSinceLastSend !== undefined && input.minutesSinceLastSend !== null && input.minutesSinceLastSend < input.minGapMinutes) return 0;
  if (getDayOff({ moment, window, holidays: input.holidays }) !== null) return 0;
  const sinceOpen = moment.minute - parseClockTime(window.start);
  const windowMinutes = getWindowMinutes(window);
  if (sinceOpen < 0 || sinceOpen >= windowMinutes) return 0;
  const slots = getSendSlots({ mailboxId: input.mailboxId, date: moment.date, count: input.dayCap, windowMinutes, minGapMinutes: input.minGapMinutes });
  const passed = slots.filter((slot) => slot <= sinceOpen).length;
  return Math.max(passed - input.usedToday, 0);
}
