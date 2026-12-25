// Upkeep of derived results: rows of another build, of a past day or past their age go, and so do old reader marks.
import { addCalendarDays, getCalendarDay } from "@softure-ai/core";
import { and, eq, isNotNull, lt, ne, or, sql } from "drizzle-orm";
import { derivedResults, resultReaders } from "../schema.js";
import type { JobsContext } from "../server/context.js";
import { MAX_BUILD_LENGTH } from "./address.js";
import { checkCount } from "./readers.js";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Rows deleted per statement, so pruning a large table never holds one long lock. */
const PRUNE_BATCH = 1000;

export interface PruneDerivedResultsInput {
  /** The build the running code stores under, as passed to `createDerivedResultStore`; rows of every other build go. */
  readonly build: string;
  /** Rows written longer ago than this many days go, whatever their build; default 30. */
  readonly maxAgeDays?: number;
  /** Reader marks last read longer ago than this many days go; default 30. */
  readonly readerDays?: number;
}

export interface PrunedDerivedResults {
  readonly results: number;
  readonly readers: number;
}

/**
 * Deletes, in batches, the derived results of another build (another deploy, another V8), of a day before today (the
 * clock's day in the app's timezone), and older than `maxAgeDays`, then reader marks older than `readerDays`. Run it
 * from a schedule (nightly) in the process that runs the current build. Throws a `RangeError` on a bad input; database
 * failures propagate.
 */
export async function pruneDerivedResults(ctx: JobsContext, input: PruneDerivedResultsInput): Promise<PrunedDerivedResults> {
  if (input.build.length === 0 || input.build.length > MAX_BUILD_LENGTH) {
    throw new RangeError(`pruneDerivedResults: build must be 1 to ${MAX_BUILD_LENGTH} characters, got ${input.build.length}`);
  }
  const maxAgeDays = input.maxAgeDays ?? 30;
  const readerDays = input.readerDays ?? 30;
  checkCount("maxAgeDays", maxAgeDays);
  checkCount("readerDays", readerDays);
  const build = `${input.build}:v8-${process.versions.v8}`;
  const today = getCalendarDay(ctx.clock, ctx.config.timezone);
  const isExpired = or(
    ne(derivedResults.build, build),
    and(isNotNull(derivedResults.day), lt(derivedResults.day, today)),
    lt(derivedResults.writtenAt, new Date(ctx.clock.now().getTime() - maxAgeDays * DAY_MS)),
  );
  let results = 0;
  for (;;) {
    const batch = ctx.db.select({ ctid: sql`ctid` }).from(derivedResults).where(isExpired).limit(PRUNE_BATCH);
    const rows = await ctx.db
      .delete(derivedResults)
      .where(sql`ctid IN (${batch})`)
      .returning({ part: derivedResults.part });
    results += rows.length;
    if (rows.length < PRUNE_BATCH) break;
  }
  const readers = await ctx.db
    .delete(resultReaders)
    .where(lt(resultReaders.lastReadOn, addCalendarDays(today, -readerDays)))
    .returning({ ownerId: resultReaders.ownerId });
  return { results, readers: readers.length };
}

/** Deletes every derived result and reader mark of `ownerId`, e.g. from the app's account deletion. Returns the count of results. */
export async function deleteDerivedResults(ctx: JobsContext, ownerId: string): Promise<number> {
  const rows = await ctx.db.delete(derivedResults).where(eq(derivedResults.ownerId, ownerId)).returning({ part: derivedResults.part });
  await ctx.db.delete(resultReaders).where(eq(resultReaders.ownerId, ownerId));
  return rows.length;
}
