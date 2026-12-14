/**
 * What a browser reports about its own page loads (`./browser`) and what the app's route records (`./next`). Shared by
 * both sides and free of imports, so the browser bundle stays small.
 */

/** The timings: a hard load's time to first byte, first contentful paint and load; a screen change inside the app. */
export const PAGE_TIMINGS = ["ttfb", "fcp", "load", "screen"] as const;

export type PageTiming = (typeof PAGE_TIMINGS)[number];

/** The device kinds: a phone-sized viewport or anything wider. */
export const PAGE_DEVICES = ["phone", "desk"] as const;

export type PageDevice = (typeof PAGE_DEVICES)[number];

/** One measured timing, labelled by the route's pattern (never a path with an id). */
export type PageTimingEntry = {
  readonly route: string;
  readonly device: PageDevice;
  readonly timing: PageTiming;
  readonly seconds: number;
};

/** The body of one report: a batch of entries. */
export type PageTimingsReport = {
  readonly entries: readonly PageTimingEntry[];
};

/** At most this many entries in one report; the browser flushes before it gets there. */
export const MAX_PAGE_TIMING_ENTRIES = 50;

/** A report's largest body in bytes. */
export const MAX_PAGE_TIMINGS_BODY_BYTES = 16_384;

/** The longest timing accepted, in seconds; a longer one is a tab left in the background, not a load. */
export const MAX_PAGE_TIMING_SECONDS = 300;
