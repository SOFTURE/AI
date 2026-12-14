// The browser entry: imports nothing beyond its own files, so it adds a few kilobytes to a client bundle and never an
// OpenTelemetry SDK or token.
export { matchRoutePattern } from "./route-pattern.js";
export { startPageTimings } from "./page-timings.js";
export type { PageTimings, PageTimingsOptions } from "./page-timings.js";
export { MAX_PAGE_TIMING_ENTRIES, MAX_PAGE_TIMING_SECONDS, PAGE_DEVICES, PAGE_TIMINGS } from "../page-timings.js";
export type { PageDevice, PageTiming, PageTimingEntry, PageTimingsReport } from "../page-timings.js";
