// The worker side: one jobs handler per source queue. A run takes one task through the hourly cap, robots.txt, the
// fetch under a hard time limit, the verdict on the page, the snapshot and the parser, and tells jobs what follows:
// done, try again later without spending an attempt, a counted failure, or pause this source only.
import { err, ok, type ErrorCode, type Ok } from "@softure-ai/core";
import {
  defineJobHandler,
  failJob,
  pauseQueueLater,
  retryJobLater,
  type JobHandlerContext,
  type JobFailure,
  type JobHandlers,
} from "@softure-ai/jobs";
import { and, eq, gt, sql } from "drizzle-orm";
import { z } from "zod";
import type { CrawledPage, ParseResult } from "../contract.js";
import type { CrawlFetcher, CrawlFetchOutcome } from "../fetcher.js";
import { tasks, type TaskRow } from "../schema.js";
import type { CrawlSource, CrawlSources } from "../sources.js";
import { classifyPage } from "./classify.js";
import { toCrawlTask, type CrawlerContext } from "./context.js";
import { createHttpFetcher, createRobotsChecker, type CrawlerHttpSeam, type RobotsChecker } from "./http-fetcher.js";
import { getCrawlerOptions } from "./options.js";
import { storeSnapshot } from "./snapshots.js";
import { recordSourceBlock, recordSourceSuccess } from "./source-state.js";
import { isTaskId } from "./tasks.js";

const HOUR_MS = 60 * 60 * 1000;

/** What a jobs handler returns. */
type JobRunResult = Ok<unknown> | JobFailure;

export interface CrawlerFetchers {
  /** Default: the guarded HTTP fetcher built from the module's `http` options. */
  readonly http?: CrawlFetcher;
  /** Required when a source uses `fetcher: "browser"`: `createPlaywrightFetcher()` from `/browser`. */
  readonly browser?: CrawlFetcher;
}

export interface CreateCrawlerJobHandlersOptions {
  readonly sources: CrawlSources;
  readonly fetchers?: CrawlerFetchers;
  /** Test seam of the HTTP fetcher and the robots.txt reads (a fixture server on loopback). */
  readonly httpSeam?: CrawlerHttpSeam;
}

const payloadSchema = z.strictObject({ taskId: z.string() });

/**
 * Handlers for the worker, one per source queue: `handlers: { ...createCrawlerJobHandlers({ sources, fetchers }) }`.
 * Throws when a source needs the browser and no browser fetcher is given.
 */
export function createCrawlerJobHandlers(options: CreateCrawlerJobHandlersOptions): JobHandlers {
  const needsBrowser = Object.values(options.sources).filter((source) => source.fetcher === "browser");
  if (needsBrowser.length > 0 && options.fetchers?.browser === undefined) {
    const names = needsBrowser.map((source) => source.name).join(", ");
    throw new Error(`@softure-ai/crawler: sources ${names} use the browser; pass fetchers.browser (createPlaywrightFetcher from @softure-ai/crawler/browser)`);
  }
  let http: CrawlFetcher | undefined = options.fetchers?.http;
  let robots: RobotsChecker | undefined;
  const runtime = (ctx: JobHandlerContext): Runtime => {
    const crawler = getCrawlerOptions(ctx.config);
    http ??= createHttpFetcher(crawler.http, options.httpSeam);
    robots ??= createRobotsChecker({ http: crawler.http, cacheSeconds: crawler.robots.cacheSeconds, now: () => ctx.clock.now().getTime() }, options.httpSeam);
    return { http, browser: options.fetchers?.browser, robots, userAgent: crawler.userAgent, honoursRobots: crawler.robots.honour };
  };
  const handlers: Record<string, JobHandlers[string]> = {};
  for (const source of Object.values(options.sources)) {
    handlers[source.queue] = defineJobHandler({
      payload: payloadSchema,
      run: async ({ taskId }, ctx) => runCrawlTask(ctx, { source, taskId, runtime: runtime(ctx) }),
    });
  }
  return handlers;
}

interface Runtime {
  readonly http: CrawlFetcher;
  readonly browser: CrawlFetcher | undefined;
  readonly robots: RobotsChecker;
  readonly userAgent: string;
  readonly honoursRobots: boolean;
}

interface RunInput {
  readonly source: CrawlSource;
  readonly taskId: string;
  readonly runtime: Runtime;
}

async function runCrawlTask(ctx: JobHandlerContext, input: RunInput): Promise<JobRunResult> {
  const { source, runtime } = input;
  if (!isTaskId(input.taskId)) return failJob("crawler.task_not_found");
  const [task] = await ctx.db.select().from(tasks).where(eq(tasks.id, input.taskId)).limit(1);
  if (task === undefined) return failJob("crawler.task_not_found", { expected: true });
  if (task.status !== "pending") return ok({ resultRef: task.id });

  const waitSeconds = await getHourlyCapWait(ctx, source);
  if (waitSeconds !== null) return pauseQueueLater("crawler.hourly_limit", waitSeconds);

  if ((source.robots ?? runtime.honoursRobots) && !(await runtime.robots.isAllowed(task.url, runtime.userAgent))) {
    await finishTask(ctx, task, { status: "unavailable", lastError: "crawler.robots_disallowed" });
    return ok({ resultRef: task.id });
  }

  const fetcher = source.fetcher === "browser" ? runtime.browser : runtime.http;
  // createCrawlerJobHandlers refuses a browser source without a browser fetcher.
  if (fetcher === undefined) throw new Error(`@softure-ai/crawler: source ${source.name} has no fetcher`);
  const outcome = await fetchWithin(fetcher, { url: task.url, source, userAgent: runtime.userAgent, signal: ctx.signal });
  // The worker took the job back (shutdown, lost lease, cancel): jobs records nothing, so the task is left untouched.
  if (ctx.signal.aborted) return err("crawler.fetch_failed");
  if (outcome.kind === "failed") {
    return outcome.isTransient ? retryTransient(ctx, task, source, outcome.error) : countFailure(ctx, task, source, outcome.error);
  }

  const page: CrawledPage = { url: task.url, finalUrl: outcome.finalUrl, status: outcome.status, html: outcome.html, fetchedAt: ctx.clock.now(), isSnapshot: false };
  const verdict = classifyPage(page, source);
  switch (verdict.kind) {
    case "blocked":
      return pauseSource(ctx, task, source, verdict.reason);
    case "transient":
      return retryTransient(ctx, task, source, "crawler.transient");
    case "http_error":
      return countFailure(ctx, task, source, "crawler.http_error", page);
    case "unavailable":
      await recordSourceSuccess(ctx, source);
      await finishTask(ctx, task, { status: "unavailable", lastError: "crawler.unavailable", page });
      return ok({ resultRef: task.id });
    case "page":
      return storeAndParse(ctx, task, source, page);
  }
}

async function storeAndParse(ctx: JobHandlerContext, task: TaskRow, source: CrawlSource, page: CrawledPage): Promise<JobRunResult> {
  const parsed = await runParser(source, page, toCrawlTask(task));
  if (parsed.kind === "blocked") return pauseSource(ctx, task, source, `parser:${parsed.code}`);
  const snapshot = await storeSnapshot(ctx, { source: source.name, html: page.html });
  // A storage failure is the app's side, not the page's: the job's backoff tries again, the task's counters stay.
  if (!snapshot.ok) return snapshot;
  await recordSourceSuccess(ctx, source);
  const stored = { page, snapshotFileId: snapshot.value.fileId, contentSha256: snapshot.value.sha256 };
  if (parsed.kind === "unavailable") {
    await finishTask(ctx, task, { status: "unavailable", lastError: parsed.code, ...stored });
  } else {
    await finishTask(ctx, task, { status: "done", lastError: null, ...stored, parse: parsed });
  }
  return ok({ resultRef: task.id });
}

export type ParserVerdict =
  | { readonly kind: "result"; readonly value: unknown }
  | { readonly kind: "parse_error"; readonly code: string }
  | { readonly kind: "unavailable"; readonly code: string }
  | { readonly kind: "blocked"; readonly code: string };

/** Runs the source's parser; a throw or a value that is not JSON is a parse error, never a crash of the run. */
export async function runParser(source: CrawlSource, page: CrawledPage, task: ReturnType<typeof toCrawlTask>): Promise<ParserVerdict> {
  let result: ParseResult<unknown>;
  try {
    result = await source.parse(page, task);
  } catch {
    return { kind: "parse_error", code: "crawler.parse_threw" };
  }
  if (result.ok) {
    const value = toJson(result.value);
    return value === undefined ? { kind: "parse_error", code: "crawler.result_not_json" } : { kind: "result", value };
  }
  if ("outcome" in result && result.outcome === "unavailable") return { kind: "unavailable", code: result.error };
  if ("outcome" in result && result.outcome === "blocked") return { kind: "blocked", code: result.error };
  return { kind: "parse_error", code: result.error };
}

function toJson(value: unknown): unknown {
  try {
    const json = JSON.stringify(value ?? null);
    return typeof json === "string" ? (JSON.parse(json) as unknown) : undefined;
  } catch {
    return undefined;
  }
}

/** The fetch under the source's hard limit: the fetcher's signal aborts at the limit, and a fetcher that ignores it is not waited for. */
async function fetchWithin(
  fetcher: CrawlFetcher,
  request: { readonly url: string; readonly source: CrawlSource; readonly userAgent: string; readonly signal: AbortSignal },
): Promise<CrawlFetchOutcome> {
  const timeoutMs = request.source.timeoutMs;
  const limit = new AbortController();
  const signal = AbortSignal.any([request.signal, limit.signal]);
  let timer: NodeJS.Timeout | undefined;
  const timedOut = new Promise<CrawlFetchOutcome>((resolve) => {
    timer = setTimeout(() => {
      limit.abort(new Error("crawl fetch timed out"));
      resolve({ kind: "failed", error: "crawler.timeout", isTransient: true });
    }, timeoutMs);
  });
  try {
    const fetched = fetcher.fetch({ url: request.url, source: request.source, userAgent: request.userAgent, timeoutMs, signal }).catch(
      (): CrawlFetchOutcome => ({ kind: "failed", error: signal.aborted ? "crawler.timeout" : "crawler.fetch_failed", isTransient: true }),
    );
    return await Promise.race([fetched, timedOut]);
  } finally {
    clearTimeout(timer);
  }
}

/** Seconds until the source may fetch again under `maxPerHour`, or null when it may now. */
async function getHourlyCapWait(ctx: CrawlerContext, source: CrawlSource): Promise<number | null> {
  if (source.maxPerHour === null) return null;
  const now = ctx.clock.now();
  const windowStart = new Date(now.getTime() - HOUR_MS);
  const [row] = await ctx.db
    .select({ count: sql<number>`count(*)::int`, oldest: sql<Date | string | null>`min(${tasks.fetchedAt})` })
    .from(tasks)
    .where(and(eq(tasks.source, source.name), gt(tasks.fetchedAt, windowStart)));
  if (row === undefined || row.count < source.maxPerHour || row.oldest === null) return null;
  const oldest = new Date(row.oldest).getTime();
  return Math.max(1, Math.ceil((oldest + HOUR_MS - now.getTime()) / 1000));
}

/** A block: the source's streak grows, the task waits (still pending), and only this source's queue pauses. */
async function pauseSource(ctx: JobHandlerContext, task: TaskRow, source: CrawlSource, reason: string): Promise<JobRunResult> {
  const seconds = await recordSourceBlock(ctx, source, reason);
  await ctx.db.update(tasks).set({ lastError: "crawler.blocked", updatedAt: ctx.clock.now() }).where(eq(tasks.id, task.id));
  return pauseQueueLater("crawler.blocked", seconds);
}

/** A transient failure: tried again after the source's delay without counting, until `transientRetries` are used. */
async function retryTransient(ctx: JobHandlerContext, task: TaskRow, source: CrawlSource, code: ErrorCode): Promise<JobRunResult> {
  if (task.transientFailures >= source.transientRetries || isLastJobAttempt(ctx)) return countFailure(ctx, task, source, code);
  await ctx.db
    .update(tasks)
    .set({ transientFailures: sql`${tasks.transientFailures} + 1`, lastError: code, updatedAt: ctx.clock.now() })
    .where(eq(tasks.id, task.id));
  return retryJobLater(code, source.transientDelaySeconds);
}

/** A counted failure: the task fails once its `maxAttempts` (or the job's own attempts) are used, else the job's backoff tries again. */
async function countFailure(ctx: JobHandlerContext, task: TaskRow, source: CrawlSource, code: ErrorCode, page?: CrawledPage): Promise<JobRunResult> {
  const failures = task.failures + 1;
  const isFinal = failures >= source.maxAttempts || isLastJobAttempt(ctx);
  await ctx.db
    .update(tasks)
    .set({
      failures,
      lastError: code,
      status: isFinal ? "failed" : "pending",
      updatedAt: ctx.clock.now(),
      ...(page === undefined ? {} : { httpStatus: page.status, finalUrl: page.finalUrl.slice(0, 4096) }),
    })
    .where(eq(tasks.id, task.id));
  return isFinal ? failJob(code) : err(code);
}

function isLastJobAttempt(ctx: JobHandlerContext): boolean {
  return ctx.job.attempts >= ctx.job.maxAttempts;
}

interface FinishInput {
  readonly status: "done" | "unavailable";
  readonly lastError: string | null;
  readonly page?: CrawledPage;
  readonly snapshotFileId?: string;
  readonly contentSha256?: string;
  readonly parse?: ParserVerdict;
}

async function finishTask(ctx: CrawlerContext, task: TaskRow, input: FinishInput): Promise<void> {
  const now = ctx.clock.now();
  const parse = input.parse;
  await ctx.db
    .update(tasks)
    .set({
      status: input.status,
      lastError: input.lastError,
      updatedAt: now,
      ...(input.page === undefined ? {} : { httpStatus: input.page.status, finalUrl: input.page.finalUrl.slice(0, 4096), fetchedAt: input.page.fetchedAt }),
      ...(input.snapshotFileId === undefined ? {} : { snapshotFileId: input.snapshotFileId, contentSha256: input.contentSha256 ?? null }),
      ...(parse === undefined
        ? {}
        : {
            result: parse.kind === "result" ? parse.value : null,
            parseError: parse.kind === "parse_error" ? parse.code : null,
            parsedAt: now,
          }),
    })
    .where(eq(tasks.id, task.id));
}
