// Shared pools (`pools` in the options): the queues that name a pool run at most its `concurrency` jobs together in
// one worker process, besides each queue's own `concurrency`. When a pool has room, its queues are claimed oldest due
// job first, so a queue named earlier never starves the others of the pool.
import { and, eq, inArray, lte, min } from "drizzle-orm";
import type { JobsOptions } from "../options.js";
import { jobs } from "../schema.js";
import type { JobsContext } from "./context.js";
import { getJobsOptions, getQueue } from "./options.js";

/** The running jobs of a worker, by queue: anything with a size (the worker's sets of leased runs). */
export type RunningByQueue = ReadonlyMap<string, { readonly size: number }>;

/** How many more jobs of `queue` this worker may claim now: its own room, capped by its pool's room. */
export function countFreeClaims(options: JobsOptions, queue: string, running: RunningByQueue): number {
  const { concurrency, pool } = getQueue(options, queue);
  const own = concurrency - (running.get(queue)?.size ?? 0);
  if (pool === undefined) return own;
  return Math.min(own, getPoolConcurrency(options, pool) - countPoolRunning(options, pool, running));
}

/**
 * The order to claim `queues` in this round: first the queues of pools that have room and more than one of these
 * queues, oldest due pending job first (a queue with none last), then every other queue in the given order. Reads
 * the database only when such a pool exists.
 */
export async function orderQueuesForClaims(ctx: JobsContext, queues: readonly string[], running: RunningByQueue): Promise<readonly string[]> {
  const options = getJobsOptions(ctx.config);
  const contested = queues.filter((queue) => {
    const { pool } = getQueue(options, queue);
    if (pool === undefined || countFreeClaims(options, queue, running) <= 0) return false;
    return queues.filter((other) => getQueue(options, other).pool === pool).length > 1;
  });
  if (contested.length === 0) return queues;

  const rows = await ctx.db
    .select({ queue: jobs.queue, oldestDueAt: min(jobs.runAt) })
    .from(jobs)
    .where(and(inArray(jobs.queue, contested), eq(jobs.status, "pending"), lte(jobs.runAt, ctx.clock.now())))
    .groupBy(jobs.queue);
  const oldest = new Map(rows.map((row) => [row.queue, row.oldestDueAt?.getTime() ?? Number.POSITIVE_INFINITY]));
  const dueAt = (queue: string): number => oldest.get(queue) ?? Number.POSITIVE_INFINITY;
  const ordered = [...contested].sort((left, right) => dueAt(left) - dueAt(right));
  return [...ordered, ...queues.filter((queue) => !contested.includes(queue))];
}

function getPoolConcurrency(options: JobsOptions, pool: string): number {
  const settings = Object.hasOwn(options.pools, pool) ? options.pools[pool] : undefined;
  // The options schema refuses a queue whose pool is not defined, so a missing one is a bug.
  if (settings === undefined) throw new Error(`@softure-ai/jobs: unknown pool "${pool}"`);
  return settings.concurrency;
}

function countPoolRunning(options: JobsOptions, pool: string, running: RunningByQueue): number {
  let count = 0;
  for (const [queue, runs] of running) {
    if (getQueue(options, queue).pool === pool) count += runs.size;
  }
  return count;
}
