// A database-backed second level for core's keyed result cache (`createStateCache({ store })` of `@softure-ai/core`):
// one row per part of one state in `jobs.derived_results`. It never fails or delays a request: a failed read is a miss,
// a write runs after the caller returned, and every failure is a `warn` line. `flush()` waits for what still runs.
import { systemClock, type Clock } from "@softure-ai/core";
import type { Queryable } from "@softure-ai/db";
import { and, eq, inArray, sql } from "drizzle-orm";
import { derivedResults } from "../schema.js";
import { consoleJobsLogger, type JobsLogger } from "../server/logger.js";
import { isPartName, MAX_BUILD_LENGTH, toRowAddress, type DerivedResultAddress, type RowAddress } from "./address.js";
import { decodeDerivedResult, encodeDerivedResult } from "./codec.js";

/** How many states the store remembers having reported a miss for, so `onMiss` fires once per state. */
const MAX_REPORTED_MISSES = 10_000;

/** A state whose read missed at least one part. */
export interface DerivedResultMiss {
  /** The state's owner; `""` for results shared by the whole app. */
  readonly ownerId: string;
  /** The state key. */
  readonly state: string;
}

export interface DerivedResultStoreOptions {
  /** The database, or a function that returns it (e.g. the configured handle, resolved on the first call). */
  readonly db: Queryable | (() => Queryable | Promise<Queryable>);
  /**
   * The fingerprint of the code that computes the results, such as a hash of its bundle: rows of another build never
   * answer, so a deploy that changed the computation starts empty. `null` (development, tests, a CLI that runs from
   * source) means nothing may be persisted: `createDerivedResultStore` returns null and the cache runs on memory alone.
   */
  readonly build: string | null;
  /** Where failures go as `warn` lines; default the console. */
  readonly logger?: JobsLogger;
  /**
   * Called once per state and process when a read misses a part, e.g. to enqueue a job that computes the parts
   * other readers will ask next (`enqueueResultRefresh`). Runs after the read returned; a failure is a `warn` line.
   */
  readonly onMiss?: (miss: DerivedResultMiss) => void | Promise<void>;
  /** The time stamped on written rows; default the system clock. */
  readonly clock?: Clock;
}

/** The store seam of core's keyed result cache, plus `flush()`. */
export interface DerivedResultStore {
  /** The stored values of `parts`. An absent part is a miss; a stored `null` is a hit. Never rejects. */
  read(state: DerivedResultAddress, parts: readonly string[]): Promise<ReadonlyMap<string, unknown>>;
  /** Keeps the parts in the background and resolves at once. Never rejects. */
  write(state: DerivedResultAddress, entries: ReadonlyMap<string, unknown>): Promise<void>;
  /** Waits for every write and `onMiss` call started so far, including those they start. */
  flush(): Promise<void>;
}

/**
 * A store for `createStateCache({ store })` or `setStateCacheStore(store)` of `@softure-ai/core`, or null when
 * `build` is null. The stored build is `build` plus the V8 version, because values are `v8.serialize`d. Throws a
 * `RangeError` for an empty `build` or one longer than 250 characters.
 */
export function createDerivedResultStore(options: DerivedResultStoreOptions): DerivedResultStore | null {
  if (options.build === null) return null;
  if (options.build.length === 0 || options.build.length > MAX_BUILD_LENGTH) {
    throw new RangeError(`createDerivedResultStore: build must be 1 to ${MAX_BUILD_LENGTH} characters, got ${options.build.length}`);
  }
  const build = `${options.build}:v8-${process.versions.v8}`;
  const logger = options.logger ?? consoleJobsLogger;
  const clock = options.clock ?? systemClock;
  const pending = new Set<Promise<void>>();
  const reportedMisses = new Set<string>();
  const getDb = async (): Promise<Queryable> => (typeof options.db === "function" ? options.db() : options.db);

  const track = (task: Promise<void>): void => {
    pending.add(task);
    void task.finally(() => pending.delete(task));
  };

  const reportMiss = (row: RowAddress): void => {
    const onMiss = options.onMiss;
    const name = `${row.ownerId}\u0000${row.state}`;
    if (onMiss === undefined || reportedMisses.has(name)) return;
    reportedMisses.add(name);
    if (reportedMisses.size > MAX_REPORTED_MISSES) {
      const oldest = reportedMisses.values().next();
      if (oldest.done !== true) reportedMisses.delete(oldest.value);
    }
    track(
      Promise.resolve()
        .then(() => onMiss({ ownerId: row.ownerId, state: row.state }))
        .then(
          () => undefined,
          (error: unknown) => logger.warn("derived results: onMiss failed", { error }),
        ),
    );
  };

  const read = async (state: DerivedResultAddress, parts: readonly string[]): Promise<ReadonlyMap<string, unknown>> => {
    const found = new Map<string, unknown>();
    const row = toRowAddress(state);
    const names = [...new Set(parts)].filter(isPartName);
    if (row === null || names.length === 0) return found;
    try {
      const db = await getDb();
      const rows = await db
        .select({ part: derivedResults.part, value: derivedResults.value })
        .from(derivedResults)
        .where(
          and(
            eq(derivedResults.ownerId, row.ownerId),
            eq(derivedResults.build, build),
            eq(derivedResults.state, row.state),
            inArray(derivedResults.part, names),
          ),
        );
      for (const { part, value } of rows) {
        // An undecodable value is a miss; the write of the recomputed part overwrites it.
        const decoded = await decodeDerivedResult(value);
        if (decoded.ok) found.set(part, decoded.value);
      }
    } catch (error) {
      logger.warn("derived results: read failed", { error });
      return found;
    }
    if (found.size < names.length) reportMiss(row);
    return found;
  };

  const persist = async (row: RowAddress, entries: ReadonlyMap<string, unknown>): Promise<void> => {
    // After the caller's turn: serializing and the insert never hold up the response that computed the values.
    await new Promise<void>((resolve) => setImmediate(resolve));
    const writtenAt = clock.now();
    const values = [];
    for (const [part, value] of entries) {
      if (!isPartName(part)) continue;
      try {
        values.push({ ownerId: row.ownerId, build, state: row.state, part, day: row.day, value: await encodeDerivedResult(value), writtenAt });
      } catch (error) {
        logger.warn("derived results: a value cannot be stored", { part, error });
      }
    }
    if (values.length === 0) return;
    try {
      const db = await getDb();
      await db
        .insert(derivedResults)
        .values(values)
        .onConflictDoUpdate({
          target: [derivedResults.ownerId, derivedResults.build, derivedResults.state, derivedResults.part],
          set: { value: sql`excluded.value`, day: sql`excluded.day`, writtenAt: sql`excluded.written_at` },
        });
    } catch (error) {
      logger.warn("derived results: write failed", { error });
    }
  };

  const write = (state: DerivedResultAddress, entries: ReadonlyMap<string, unknown>): Promise<void> => {
    const row = toRowAddress(state);
    if (row !== null && entries.size > 0) track(persist(row, entries));
    return Promise.resolve();
  };

  const flush = async (): Promise<void> => {
    while (pending.size > 0) await Promise.all(pending);
  };

  return { read, write, flush };
}
