// Reading and steering jobs: look one up, list the recent ones, cancel one that has not started or ask a running one
// to stop, run a failed one again.
import { err, ok, type Err, type Ok } from "@softure-ai/core";
import { isConstraintViolation } from "@softure-ai/db/request";
import { and, desc, eq, inArray, isNotNull, or, sql, type SQL } from "drizzle-orm";
import type { Job, JobStatus } from "../contract.js";
import { jobs } from "../schema.js";
import type { JobsContext } from "./context.js";
import { parseJobId, toJob } from "./job-row.js";

const UNIQUE_VIOLATION = "23505";
const DEFAULT_RECENT_LIMIT = 50;
const MAX_RECENT_LIMIT = 500;

/** A job status, or `retrying`: a pending job whose last attempt failed and that waits for its next one. */
export type RecentJobStatus = JobStatus | "retrying";

export interface ListRecentJobsInput {
  readonly statuses: readonly RecentJobStatus[];
  readonly queue?: string;
  /** Default 50, at most 500. */
  readonly limit?: number;
}

export type CancelJobResult = Ok<Job> | Err<"jobs.not_found" | "jobs.not_cancellable">;
export type RetryJobResult = Ok<Job> | Err<"jobs.not_found" | "jobs.not_retryable" | "jobs.dedup_key_taken">;

/** The job with this id, or null. */
export async function getJob(ctx: JobsContext, id: string): Promise<Job | null> {
  const jobId = parseJobId(id);
  if (jobId === null) return null;
  const [row] = await ctx.db.select().from(jobs).where(eq(jobs.id, jobId)).limit(1);
  return row === undefined ? null : toJob(row);
}

/** At most this many ids in one `getJobs` call: a page of jobs, never a table scan. */
export const MAX_GET_JOBS = 500;

/**
 * The jobs with these ids in one query, by id; an id that names no job (or is not a job id) is left out, and a repeated
 * id is read once. A page that shows many jobs at once reads them with this instead of one `getJob` per row. Throws on
 * more than 500 ids.
 */
export async function getJobs(ctx: JobsContext, ids: readonly string[]): Promise<ReadonlyMap<string, Job>> {
  if (ids.length > MAX_GET_JOBS) throw new RangeError(`@softure-ai/jobs: getJobs takes at most ${String(MAX_GET_JOBS)} ids, got ${String(ids.length)}`);
  const jobIds = [...new Set(ids.map(parseJobId).filter((id): id is bigint => id !== null))];
  if (jobIds.length === 0) return new Map();
  const rows = await ctx.db.select().from(jobs).where(inArray(jobs.id, jobIds));
  return new Map(rows.map((row) => { const job = toJob(row); return [job.id, job] as const; }));
}

/**
 * Jobs in any of `statuses`, most recently changed first: for an overview page. The payload is in each `Job`; a page
 * that shows them leaves it out. Throws on an invalid limit.
 */
export async function listRecentJobs(ctx: JobsContext, input: ListRecentJobsInput): Promise<Job[]> {
  const limit = input.limit ?? DEFAULT_RECENT_LIMIT;
  if (!(Number.isInteger(limit) && limit >= 1 && limit <= MAX_RECENT_LIMIT)) {
    throw new RangeError(`@softure-ai/jobs: listRecentJobs limit must be an integer from 1 to ${String(MAX_RECENT_LIMIT)}`);
  }
  const statuses = input.statuses.filter((status): status is JobStatus => status !== "retrying");
  const matches: SQL[] = [];
  if (statuses.length > 0) matches.push(inArray(jobs.status, statuses));
  if (input.statuses.includes("retrying")) matches.push(and(eq(jobs.status, "pending"), isNotNull(jobs.lastError)) as SQL);
  if (matches.length === 0) return [];
  const rows = await ctx.db
    .select()
    .from(jobs)
    .where(and(or(...matches), input.queue === undefined ? undefined : eq(jobs.queue, input.queue)))
    .orderBy(desc(jobs.updatedAt), desc(jobs.id))
    .limit(limit);
  return rows.map(toJob);
}

/**
 * Cancels a pending job (also one waiting for a retry). A running job cannot be cancelled here: its handler has the
 * work; `requestJobCancel` asks it to stop.
 */
export async function cancelJob(ctx: JobsContext, id: string): Promise<CancelJobResult> {
  const jobId = parseJobId(id);
  if (jobId === null) return err("jobs.not_found");
  const now = ctx.clock.now();
  const [row] = await ctx.db
    .update(jobs)
    .set({ status: "cancelled", finishedAt: now, updatedAt: now })
    .where(and(eq(jobs.id, jobId), eq(jobs.status, "pending")))
    .returning();
  if (row !== undefined) return ok(toJob(row));
  return (await getJob(ctx, id)) === null ? err("jobs.not_found") : err("jobs.not_cancellable");
}

/**
 * Cancels a pending job like `cancelJob`, or asks a running one to stop: `cancel_requested_at` is set (a repeated
 * request keeps the first time) and the job is returned still `running`. Its worker sees the request on the next
 * heartbeat (or progress write), aborts the handler's `signal` with a `JobCancelledError`, and the job ends `cancelled`
 * once the handler returns, not retried. A job that finishes before its worker sees the request keeps its outcome,
 * unless that outcome is a retry. `jobs.not_cancellable` for a finished job.
 */
export async function requestJobCancel(ctx: JobsContext, id: string): Promise<CancelJobResult> {
  const cancelled = await cancelJob(ctx, id);
  if (cancelled.ok || cancelled.error === "jobs.not_found") return cancelled;
  const jobId = parseJobId(id);
  if (jobId === null) return err("jobs.not_found");
  const now = ctx.clock.now();
  const [row] = await ctx.db
    .update(jobs)
    .set({ cancelRequestedAt: sql`coalesce(${jobs.cancelRequestedAt}, ${now.toISOString()}::timestamptz)` })
    .where(and(eq(jobs.id, jobId), eq(jobs.status, "running")))
    .returning();
  if (row !== undefined) return ok(toJob(row));
  // The job left `running` between the two statements: pending again (a retry) is cancelled now.
  const job = await getJob(ctx, id);
  if (job?.status === "pending") return cancelJob(ctx, id);
  return job === null ? err("jobs.not_found") : err("jobs.not_cancellable");
}

/**
 * Runs a failed or cancelled job again from scratch: pending, due now, attempts back to 0. Refused with
 * `jobs.dedup_key_taken` while another live job of its queue has the same dedup key.
 */
export async function retryJob(ctx: JobsContext, id: string): Promise<RetryJobResult> {
  const jobId = parseJobId(id);
  if (jobId === null) return err("jobs.not_found");
  const now = ctx.clock.now();
  try {
    const [row] = await ctx.db
      .update(jobs)
      .set({ status: "pending", attempts: 0, runAt: now, finishedAt: null, progress: null, progressAt: null, cancelRequestedAt: null, resultRef: null, updatedAt: now })
      .where(and(eq(jobs.id, jobId), inArray(jobs.status, ["failed", "cancelled"])))
      .returning();
    if (row !== undefined) return ok(toJob(row));
  } catch (error) {
    if (isConstraintViolation(error, { code: UNIQUE_VIOLATION, constraint: "jobs_dedup_key_idx" })) return err("jobs.dedup_key_taken");
    throw error;
  }
  return (await getJob(ctx, id)) === null ? err("jobs.not_found") : err("jobs.not_retryable");
}
