// Crawl tasks: one row per source and URL, and the job that fetches it. A task is enqueued in the caller's
// transaction when it passes one, like `enqueueJob`.
import { randomUUID } from "node:crypto";
import { err, ok, type Err, type Ok } from "@softure-ai/core";
import { enqueueJob } from "@softure-ai/jobs/server";
import { and, desc, eq, sql } from "drizzle-orm";
import type { CrawlTask, CrawlTaskStatus } from "../contract.js";
import { tasks } from "../schema.js";
import type { CrawlSources } from "../sources.js";
import { toCrawlTask, type CrawlerContext } from "./context.js";

const MAX_URL_LENGTH = 4096;
const MAX_META_BYTES = 16 * 1024;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface EnqueueCrawlInput {
  readonly source: string;
  /** An `http:` or `https:` URL, at most 4096 characters. */
  readonly url: string;
  /** JSON the parser receives as `task.meta` (a campaign id, the phrase that found the URL); at most 16 KiB. */
  readonly meta?: Readonly<Record<string, unknown>>;
  /** Fetch again a URL that is already `done` or `unavailable` (a periodic refresh); default false. */
  readonly refresh?: boolean;
}

export interface EnqueuedCrawl {
  readonly task: CrawlTask;
  /** The fetch job, or null when the task was already done and not refreshed. */
  readonly jobId: string | null;
  /** True when the URL already had a task (`meta` is then left as it was). */
  readonly isExisting: boolean;
}

export type EnqueueCrawlResult = Ok<EnqueuedCrawl> | Err<"crawler.unknown_source" | "crawler.invalid_url" | "crawler.invalid_meta">;

/**
 * Adds a URL of a source to crawl, or finds its task. A new or `failed` task (or any task with `refresh`) is set
 * `pending` with its counters cleared and gets a fetch job on the source's queue (dedup key `crawl:<task id>`, so a
 * second call joins the live job); a `pending` one gets its job back if it lost it; a `done` or `unavailable` one is
 * returned as it is. Pass the caller's transaction as `ctx.db` to enqueue with the caller's own write.
 */
export async function enqueueCrawl(ctx: CrawlerContext, sources: CrawlSources, input: EnqueueCrawlInput): Promise<EnqueueCrawlResult> {
  const source = Object.hasOwn(sources, input.source) ? sources[input.source] : undefined;
  if (source === undefined) return err("crawler.unknown_source");
  if (!isCrawlableUrl(input.url)) return err("crawler.invalid_url");
  const meta = input.meta ?? {};
  if (!isStorableMeta(meta)) return err("crawler.invalid_meta");
  const now = ctx.clock.now();

  const run = async (db: CrawlerContext["db"]) => {
    const inserted = await db
      .insert(tasks)
      .values({ id: randomUUID(), source: source.name, url: input.url, meta, status: "pending", createdAt: now, updatedAt: now })
      .onConflictDoNothing()
      .returning();
    let row = inserted[0];
    const isExisting = row === undefined;
    if (row === undefined) {
      const [found] = await db
        .select()
        .from(tasks)
        .where(and(eq(tasks.source, source.name), sql`md5(${tasks.url}) = md5(${input.url})`, eq(tasks.url, input.url)))
        .for("update");
      if (found === undefined) throw new Error("@softure-ai/crawler: a task conflicted on insert and then could not be found");
      row = found;
      const isRestart = row.status === "failed" || (input.refresh === true && row.status !== "pending");
      if (!isRestart && row.status !== "pending") return { row, jobId: null, isExisting };
      if (isRestart) {
        const [reset] = await db
          .update(tasks)
          .set({ status: "pending", failures: 0, transientFailures: 0, lastError: null, updatedAt: now })
          .where(eq(tasks.id, row.id))
          .returning();
        if (reset !== undefined) row = reset;
      }
    }
    const job = await enqueueJob({ ...ctx, db }, { queue: source.queue, payload: { taskId: row.id }, dedupKey: `crawl:${row.id}`, origin: "crawler" });
    return { row, jobId: job.id, isExisting };
  };

  const done = await runInTransaction(ctx.db, run);
  return ok({ task: toCrawlTask(done.row), jobId: done.jobId, isExisting: done.isExisting });
}

/** A task by id, or null. */
export async function getCrawlTask(ctx: CrawlerContext, taskId: string): Promise<CrawlTask | null> {
  if (!UUID_PATTERN.test(taskId)) return null;
  const [row] = await ctx.db.select().from(tasks).where(eq(tasks.id, taskId)).limit(1);
  return row === undefined ? null : toCrawlTask(row);
}

export interface ListCrawlTasksInput {
  readonly source?: string;
  readonly status?: CrawlTaskStatus;
  /** Newest change first; default 100, at most 1000. */
  readonly limit?: number;
}

/** Tasks, most recently changed first. */
export async function listCrawlTasks(ctx: CrawlerContext, input: ListCrawlTasksInput = {}): Promise<CrawlTask[]> {
  const conditions = [];
  if (input.source !== undefined) conditions.push(eq(tasks.source, input.source));
  if (input.status !== undefined) conditions.push(eq(tasks.status, input.status));
  const limit = Math.min(Math.max(input.limit ?? 100, 1), 1000);
  const rows = await ctx.db
    .select()
    .from(tasks)
    .where(conditions.length === 0 ? undefined : and(...conditions))
    .orderBy(desc(tasks.updatedAt), desc(tasks.id))
    .limit(limit);
  return rows.map(toCrawlTask);
}

function isCrawlableUrl(value: string): boolean {
  if (value.length === 0 || value.length > MAX_URL_LENGTH) return false;
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") && url.username === "" && url.password === "";
  } catch {
    return false;
  }
}

/** Runs `work` in a transaction, or inside the caller's when `db` already is one (PGlite and drizzle nest as savepoints). */
async function runInTransaction<T>(db: CrawlerContext["db"], work: (tx: CrawlerContext["db"]) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => work(tx));
}

/** Whether `taskId` looks like a task id; the handler fails a malformed payload at once. */
export function isTaskId(taskId: string): boolean {
  return UUID_PATTERN.test(taskId);
}

function isStorableMeta(meta: Readonly<Record<string, unknown>>): boolean {
  try {
    const json = JSON.stringify(meta);
    return typeof json === "string" && Buffer.byteLength(json) <= MAX_META_BYTES;
  } catch {
    return false; // A cycle or a BigInt: not JSON.
  }
}
