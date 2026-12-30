// The benchmarked server's garbage collections (issue #2111): how a server stayed inside its memory limit, by collecting
// often or with long pauses. A preload (`collections-preload`) observes the server's `gc` performance entries and
// writes the totals to a file every second and on exit; the parent reads the file once the server stopped. Written
// while the server runs, so a server the kernel killed for memory still leaves the numbers of its last second.
import { renameSync, writeFileSync } from "node:fs";
import { readFile, rename, writeFile } from "node:fs/promises";
import { PerformanceObserver, type PerformanceEntry } from "node:perf_hooks";

/** The module to preload with `node --import` into the benchmarked server to watch its collections. */
export const COLLECTION_WATCH_PRELOAD = "@softure-ai/testing/bench/collections-preload";

/** The environment variable that names the file the preload writes. */
export const COLLECTIONS_FILE_ENV = "SOFTURE_BENCH_COLLECTIONS_FILE";

/** The environment variable that sets the pause threshold, in ms. */
export const COLLECTIONS_PAUSE_ENV = "SOFTURE_BENCH_COLLECTIONS_PAUSE_MS";

/** Pauses longer than this, in ms, are counted apart by default. */
export const DEFAULT_PAUSE_THRESHOLD_MS = 50;

/** How often the preload writes its file, in ms. */
export const COLLECTIONS_WRITE_INTERVAL_MS = 1_000;

/** Collections of one kind: how many and their time in all, in ms. */
export interface CollectionTotals {
  readonly count: number;
  readonly ms: number;
}

/** The server's collections so far. */
export interface CollectionsReport {
  /** Scavenges of the young generation (V8 minor collections). */
  readonly short: CollectionTotals;
  /** Mark-compact collections of the whole heap (V8 major collections). */
  readonly full: CollectionTotals;
  /** Incremental marking steps and weak callbacks: pauses that belong to full collections. */
  readonly incremental: CollectionTotals;
  /** The longest single pause, in ms. */
  readonly longestPauseMs: number;
  readonly pauseThresholdMs: number;
  /** Pauses longer than `pauseThresholdMs`. */
  readonly pausesOverThreshold: number;
}

/** The kind of a pause, as `detail.kind` of a `gc` performance entry gives it. */
export type CollectionKind = "short" | "full" | "incremental";

/** `perf_hooks.constants.NODE_PERFORMANCE_GC_*` values to the kind of pause. */
const GC_KINDS: Readonly<Record<number, CollectionKind>> = { 1: "short", 4: "full", 8: "incremental", 16: "incremental" };

export interface CollectionWatchOptions {
  /** The file the totals are written to. */
  readonly file: string;
  /** Pauses longer than this, in ms, are counted apart. Default: 50. */
  readonly pauseThresholdMs?: number;
  /** How often the file is written, in ms. Default: 1000. */
  readonly intervalMs?: number;
}

/** A running watch: `read()` the totals so far, `stop()` observing and write the file a last time. */
export interface CollectionWatch {
  read(): CollectionsReport;
  stop(): void;
}

/**
 * Observes this process's `gc` entries and writes the totals to `file` every `intervalMs` (a timer that keeps no
 * process alive) and once more when the process exits. All writes are synchronous, so the last one is the stop's.
 * The preload runs it with the file and threshold from the environment.
 */
export function startCollectionWatch(options: CollectionWatchOptions): CollectionWatch {
  let report = emptyCollections(options.pauseThresholdMs);
  const observer = new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      report = recordEntry(report, entry);
    }
  });
  observer.observe({ entryTypes: ["gc"] });
  // Every write runs synchronously on this thread (#2158): an async write runs on the thread pool, where it could
  // move the shared temp file away from the stop's write or land after it with an older report. The report is a few
  // hundred bytes, written once a second.
  const timer = setInterval(() => {
    try {
      writeCollectionsFileSync(options.file, report);
    } catch {
      // A failed periodic write is retried on the next tick; the stop's write reports its own failure.
    }
  }, options.intervalMs ?? COLLECTIONS_WRITE_INTERVAL_MS);
  timer.unref();
  let stopped = false;
  const stop = (): void => {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    process.off("exit", stop);
    // Entries not yet delivered to the callback still count.
    for (const entry of observer.takeRecords()) {
      report = recordEntry(report, entry);
    }
    observer.disconnect();
    writeCollectionsFileSync(options.file, report);
  };
  process.on("exit", stop);
  writeCollectionsFileSync(options.file, report);
  return { read: () => report, stop };
}

/** Adds one `gc` performance entry: its kind from `detail.kind`, its duration. */
function recordEntry(report: CollectionsReport, entry: PerformanceEntry): CollectionsReport {
  // `detail` is typed on the DOM's PerformanceMark only; Node sets it on `gc` entries.
  const detail = (entry as { detail?: unknown }).detail;
  const kind = typeof detail === "object" && detail !== null ? (detail as { kind?: unknown }).kind : undefined;
  return recordCollection(report, readCollectionKind(kind), entry.duration);
}

/** The watch's options from the environment the parent set; throws when the file is not named. */
export function readCollectionWatchEnv(env: NodeJS.ProcessEnv): CollectionWatchOptions {
  const file = env[COLLECTIONS_FILE_ENV];
  if (file === undefined || file === "") throw new Error(`${COLLECTION_WATCH_PRELOAD} needs ${COLLECTIONS_FILE_ENV}, the file to write the collections to.`);
  const threshold = env[COLLECTIONS_PAUSE_ENV];
  return { file, ...(threshold === undefined || threshold === "" ? {} : { pauseThresholdMs: Number(threshold) }) };
}

/** The kind of a `gc` entry's `detail.kind`; an unknown flag counts with the incremental pauses. */
export function readCollectionKind(flag: unknown): CollectionKind {
  return (typeof flag === "number" ? GC_KINDS[flag] : undefined) ?? "incremental";
}

/** No collections yet. */
export function emptyCollections(pauseThresholdMs: number = DEFAULT_PAUSE_THRESHOLD_MS): CollectionsReport {
  if (!Number.isFinite(pauseThresholdMs) || pauseThresholdMs < 0) {
    throw new Error(`pauseThresholdMs must be a number of 0 or more, got ${String(pauseThresholdMs)}.`);
  }
  const none = { count: 0, ms: 0 };
  return { short: none, full: none, incremental: none, longestPauseMs: 0, pauseThresholdMs, pausesOverThreshold: 0 };
}

/** The report with one more pause of `kind` that took `ms`. */
export function recordCollection(report: CollectionsReport, kind: CollectionKind, ms: number): CollectionsReport {
  const totals = report[kind];
  return {
    ...report,
    [kind]: { count: totals.count + 1, ms: totals.ms + ms },
    longestPauseMs: Math.max(report.longestPauseMs, ms),
    pausesOverThreshold: report.pausesOverThreshold + (ms > report.pauseThresholdMs ? 1 : 0),
  };
}

/** One report line: the collections of each kind, the longest pause and the pauses over the threshold. */
export function formatCollections(report: CollectionsReport): string {
  const incremental = report.incremental.count === 0 ? "" : `, ${formatTotals(report.incremental, "incremental")}`;
  return (
    `Server collections: ${formatTotals(report.short, "short")}, ${formatTotals(report.full, "full")}${incremental}; ` +
    `the longest pause ${formatMs(report.longestPauseMs)} ms, ${String(report.pausesOverThreshold)} over ${formatMs(report.pauseThresholdMs)} ms.`
  );
}

/** The report the preload wrote to `path`; `undefined` when it wrote none (the server ended before its first write). */
export async function readCollectionsFile(path: string): Promise<CollectionsReport | undefined> {
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch {
    // No file yet: the watch has not written.
    return undefined;
  }
  const parsed: unknown = JSON.parse(text);
  if (!isCollectionsReport(parsed)) throw new Error(`${path} is not a collections report.`);
  return parsed;
}

/** Writes `report` to `path` through a file beside it, so a reader never sees half a report. */
export async function writeCollectionsFile(path: string, report: CollectionsReport): Promise<void> {
  await writeFile(`${path}.next`, JSON.stringify(report));
  await rename(`${path}.next`, path);
}

/** `writeCollectionsFile` for an exiting process, which cannot wait. */
export function writeCollectionsFileSync(path: string, report: CollectionsReport): void {
  writeFileSync(`${path}.next`, JSON.stringify(report));
  renameSync(`${path}.next`, path);
}

function isTotals(value: unknown): value is CollectionTotals {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return typeof record.count === "number" && typeof record.ms === "number";
}

function isCollectionsReport(value: unknown): value is CollectionsReport {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    isTotals(record.short) &&
    isTotals(record.full) &&
    isTotals(record.incremental) &&
    typeof record.longestPauseMs === "number" &&
    typeof record.pauseThresholdMs === "number" &&
    typeof record.pausesOverThreshold === "number"
  );
}

function formatTotals(totals: CollectionTotals, kind: string): string {
  return `${String(totals.count)} ${kind} (${formatMs(totals.ms)} ms in all)`;
}

function formatMs(ms: number): string {
  return ms < 10 && !Number.isInteger(ms) ? ms.toFixed(1) : String(Math.round(ms));
}
