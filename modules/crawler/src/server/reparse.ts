// Re-parsing: a parser change runs over the stored snapshots of a source without fetching a page again.
import { and, asc, eq, gt, gte, inArray, isNotNull } from "drizzle-orm";
import { tasks } from "../schema.js";
import type { CrawlSources } from "../sources.js";
import { toCrawlTask, type CrawlerContext } from "./context.js";
import { runParser, type ParserVerdict } from "./handler.js";
import { readSnapshot } from "./snapshots.js";

const BATCH = 100;

export interface ReparseSourceInput {
  readonly source: string;
  /** Only pages fetched at or after this time; default every stored page. */
  readonly since?: Date;
}

export interface ReparseReport {
  /** Tasks the parser read again and that got a result. */
  readonly reparsed: number;
  /** Tasks whose parse failed (kept as `parseError`, the old result dropped). */
  readonly failed: number;
  /** Tasks the parser now calls gone or private. */
  readonly unavailable: number;
  /** Tasks whose snapshot expired or was deleted: left as they were. */
  readonly expired: number;
  /** Tasks that changed while their page was parsed (for example a refresh was queued): left as they are now. */
  readonly skipped: number;
}

/**
 * Runs the source's current parser over the stored snapshots of its `done` and `unavailable` tasks fetched since
 * `since`, oldest first, and stores what it returns. A parser that now reports a block is kept as a parse error: a
 * stored page cannot be fetched again here. Throws for a source the app did not define.
 */
export async function reparseSource(ctx: CrawlerContext, sources: CrawlSources, input: ReparseSourceInput): Promise<ReparseReport> {
  const source = Object.hasOwn(sources, input.source) ? sources[input.source] : undefined;
  if (source === undefined) throw new Error(`@softure-ai/crawler: reparseSource: unknown source "${input.source}"`);
  const report = { reparsed: 0, failed: 0, unavailable: 0, expired: 0, skipped: 0 };
  let afterId: string | null = null;
  for (;;) {
    const conditions = [eq(tasks.source, source.name), inArray(tasks.status, ["done", "unavailable"]), isNotNull(tasks.snapshotFileId), isNotNull(tasks.fetchedAt)];
    if (input.since !== undefined) conditions.push(gte(tasks.fetchedAt, input.since));
    if (afterId !== null) conditions.push(gt(tasks.id, afterId));
    const rows = await ctx.db.select().from(tasks).where(and(...conditions)).orderBy(asc(tasks.id)).limit(BATCH);
    for (const row of rows) {
      const html = row.snapshotFileId === null ? null : await readSnapshot(ctx, { source: source.name, fileId: row.snapshotFileId });
      if (html === null || row.fetchedAt === null) {
        report.expired += 1;
        continue;
      }
      const page = { url: row.url, finalUrl: row.finalUrl ?? row.url, status: row.httpStatus ?? 200, html, fetchedAt: row.fetchedAt, isSnapshot: true };
      const verdict = await runParser(source, page, toCrawlTask(row));
      const now = ctx.clock.now();
      const isStored = await storeVerdict(ctx, row, toTaskUpdate(verdict, now));
      if (!isStored) report.skipped += 1;
      else if (verdict.kind === "result") report.reparsed += 1;
      else if (verdict.kind === "unavailable") report.unavailable += 1;
      else report.failed += 1;
    }
    const last = rows.at(-1);
    if (last === undefined || rows.length < BATCH) break;
    afterId = last.id;
  }
  return report;
}

type TaskRow = typeof tasks.$inferSelect;
type TaskUpdate = Pick<TaskRow, "status" | "lastError" | "result" | "parseError" | "parsedAt" | "updatedAt">;

/** The task's new state for a re-parse verdict; a block is kept as a parse error (a stored page cannot be fetched again). */
function toTaskUpdate(verdict: ParserVerdict, now: Date): TaskUpdate {
  switch (verdict.kind) {
    case "result":
      return { status: "done", lastError: null, result: verdict.value, parseError: null, parsedAt: now, updatedAt: now };
    case "unavailable":
      return { status: "unavailable", lastError: verdict.code, result: null, parseError: null, parsedAt: now, updatedAt: now };
    case "parse_error":
    case "blocked":
      return { status: "done", lastError: null, result: null, parseError: verdict.code, parsedAt: now, updatedAt: now };
  }
}

/**
 * Stores the update only if the task is still as it was read (`done` or `unavailable`, same `updatedAt`): a refresh
 * queued while the parser ran keeps its `pending` task. Returns whether the update was stored.
 */
async function storeVerdict(ctx: CrawlerContext, row: TaskRow, update: TaskUpdate): Promise<boolean> {
  const stored = await ctx.db
    .update(tasks)
    .set(update)
    .where(and(eq(tasks.id, row.id), inArray(tasks.status, ["done", "unavailable"]), eq(tasks.updatedAt, row.updatedAt)))
    .returning({ id: tasks.id });
  return stored.length > 0;
}
