// Reader marks: who read derived results, and the last day they did, so a job can warm the owners seen lately.
import { getCalendarDay, addCalendarDays } from "@softure-ai/core";
import { desc, gte, max, sql } from "drizzle-orm";
import { resultReaders } from "../schema.js";
import type { JobsContext } from "../server/context.js";
import { consoleJobsLogger, type JobsLogger } from "../server/logger.js";
import { MAX_OWNER_ID_LENGTH } from "./address.js";

/** A reader kind: lowercase letters, digits, `_ . : -`, starting with a letter, up to 63 characters (`page`, `mcp.tool`). */
export const RESULT_READER = /^[a-z][a-z0-9_.:-]{0,62}$/;
/** How many owner and reader pairs the process remembers having marked today. */
const MAX_REMEMBERED_MARKS = 10_000;

const markedOn = new Map<string, string>();

export interface MarkResultReaderInput {
  /** The owner whose results were read. */
  readonly ownerId: string;
  /** What read them, e.g. `page` or `mcp.tool`. */
  readonly reader: string;
}

export interface MarkResultReaderOptions {
  /** Where a failure goes as a `warn` line; default the console. */
  readonly logger?: JobsLogger;
}

/**
 * Records that `ownerId` read results through `reader` today (the clock's day in the app's timezone). One upsert per
 * owner, reader and day per process; the stored day only moves forward. Never rejects: an invalid input or a database
 * failure is a `warn` line, so it can run on a request path without being awaited.
 */
export async function markResultReader(ctx: JobsContext, input: MarkResultReaderInput, options: MarkResultReaderOptions = {}): Promise<void> {
  const logger = options.logger ?? consoleJobsLogger;
  if (input.ownerId.length === 0 || input.ownerId.length > MAX_OWNER_ID_LENGTH || !RESULT_READER.test(input.reader)) {
    logger.warn("derived results: invalid reader mark", { reader: input.reader });
    return;
  }
  const today = getCalendarDay(ctx.clock, ctx.config.timezone);
  const name = `${input.ownerId}\u0000${input.reader}`;
  if (markedOn.get(name) === today) return;
  try {
    await ctx.db
      .insert(resultReaders)
      .values({ ownerId: input.ownerId, reader: input.reader, lastReadOn: today })
      .onConflictDoUpdate({
        target: [resultReaders.ownerId, resultReaders.reader],
        set: { lastReadOn: sql`excluded.last_read_on` },
        setWhere: sql`${resultReaders.lastReadOn} < excluded.last_read_on`,
      });
  } catch (error) {
    logger.warn("derived results: reader mark failed", { error });
    return;
  }
  markedOn.delete(name);
  markedOn.set(name, today);
  if (markedOn.size > MAX_REMEMBERED_MARKS) {
    const oldest = markedOn.keys().next();
    if (oldest.done !== true) markedOn.delete(oldest.value);
  }
}

export interface ListRecentResultOwnersInput {
  /** Owners read on one of the last `days` days, today included; default 7. */
  readonly days?: number;
  /** The most owners returned, the most recently read first; default 200. */
  readonly limit?: number;
}

/** The owners whose results were read lately, the most recently read first. Throws a `RangeError` on a bad bound. */
export async function listRecentResultOwners(ctx: JobsContext, input: ListRecentResultOwnersInput = {}): Promise<string[]> {
  const days = input.days ?? 7;
  const limit = input.limit ?? 200;
  checkCount("days", days);
  checkCount("limit", limit);
  const since = addCalendarDays(getCalendarDay(ctx.clock, ctx.config.timezone), 1 - days);
  const lastRead = max(resultReaders.lastReadOn);
  const rows = await ctx.db
    .select({ ownerId: resultReaders.ownerId, lastRead })
    .from(resultReaders)
    .where(gte(resultReaders.lastReadOn, since))
    .groupBy(resultReaders.ownerId)
    .orderBy(desc(lastRead), resultReaders.ownerId)
    .limit(limit);
  return rows.map((row) => row.ownerId);
}

export function checkCount(name: string, value: number): void {
  if (!Number.isSafeInteger(value) || value < 1) throw new RangeError(`derived results: ${name} must be a positive whole number, got ${String(value)}`);
}

/** Forgets the marks this process remembers, so tests start clean. */
export function resetResultReaderMarks(): void {
  markedOn.clear();
}
