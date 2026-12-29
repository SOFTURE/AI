// Shared pools (`pools` in the options): the queues that name a pool run at most its `concurrency` jobs together in
// one worker process, besides each queue's own `concurrency`. When a pool has room, its queues are claimed oldest due
// job first, so a queue named earlier never starves the others of the pool. A round claims only from the queues that
// have something to claim, which one read names.
import { and, eq, inArray, lte, or, sql } from "drizzle-orm";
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
 * The queues to claim from in this round, in claim order: among `queues` with a free slot, those that hold a pending
 * job that is due or a running job whose lease ended (a claim cancels, fails or takes it again). The queues of pools
 * that have room and more than one of these queues come first, oldest due pending job first (a queue with only ended
 * leases last), then every other queue in the given order. One read whatever the number of queues, and none when no
 * queue has a free slot: a queue left out is one where a claim would change nothing.
 */
export async function listClaimableQueues(ctx: JobsContext, queues: readonly string[], running: RunningByQueue): Promise<readonly string[]> {
  const options = getJobsOptions(ctx.config);
  const free = queues.filter((queue) => countFreeClaims(options, queue, running) > 0);
  if (free.length === 0) return [];

  const now = ctx.clock.now();
  const rows = await ctx.db
    .select({ queue: jobs.queue, oldestDueAt: sql<Date | string | null>`min(${jobs.runAt}) filter (where ${jobs.status} = 'pending')` })
    .from(jobs)
    .where(
      and(
        inArray(jobs.queue, free),
        or(and(eq(jobs.status, "pending"), lte(jobs.runAt, now)), and(eq(jobs.status, "running"), lte(jobs.lockedUntil, now))),
      ),
    )
    .groupBy(jobs.queue);
  const oldest = new Map(rows.map((row) => [row.queue, row.oldestDueAt === null ? Number.POSITIVE_INFINITY : new Date(row.oldestDueAt).getTime()]));
  const withWork = free.filter((queue) => oldest.has(queue));
  const contested = withWork.filter((queue) => {
    const { pool } = getQueue(options, queue);
    return pool !== undefined && free.filter((other) => getQueue(options, other).pool === pool).length > 1;
  });
  const dueAt = (queue: string): number => oldest.get(queue) ?? Number.POSITIVE_INFINITY;
  const ordered = [...contested].sort((left, right) => dueAt(left) - dueAt(right));
  return [...ordered, ...withWork.filter((queue) => !contested.includes(queue))];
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
