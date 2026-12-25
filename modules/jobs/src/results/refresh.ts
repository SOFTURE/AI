// The refresh pattern: a miss enqueues a job that computes an owner's results ahead, and a warm-up enqueues one for
// every owner read lately (from a nightly schedule and at start). The job's handler, and which parts it computes, are
// the app's.
import { buildDedupKey } from "../server/dedup-key.js";
import type { JobsContext } from "../server/context.js";
import { enqueueJob, type EnqueuedJob } from "../server/enqueue.js";
import { listRecentResultOwners } from "./readers.js";

/** The dedup key prefix of refresh jobs: one live refresh per queue and owner. */
export const RESULT_REFRESH_DEDUP_PREFIX = "results.refresh";

export interface EnqueueResultRefreshInput {
  /** The app's refresh queue, defined in `jobs({ queues })`; its handler reads `payload.ownerId`. */
  readonly queue: string;
  /** The owner whose results the job computes. */
  readonly ownerId: string;
  /** Seconds until the job is due, so the request that missed finishes first; default 20. */
  readonly delaySeconds?: number;
}

/**
 * Enqueues a refresh of `ownerId`'s results with payload `{ ownerId }`. While one is pending or running on the queue, a
 * second call returns it (`isDuplicate: true`), so a burst of misses is one job. Throws like `enqueueJob`.
 */
export async function enqueueResultRefresh(ctx: JobsContext, input: EnqueueResultRefreshInput): Promise<EnqueuedJob> {
  return enqueueJob(ctx, {
    queue: input.queue,
    payload: { ownerId: input.ownerId },
    delaySeconds: input.delaySeconds ?? 20,
    dedupKey: buildDedupKey(RESULT_REFRESH_DEDUP_PREFIX, [input.ownerId]),
  });
}

export interface WarmRecentResultOwnersInput {
  /** The app's refresh queue. */
  readonly queue: string;
  /** Owners read on one of the last `days` days; default 7. */
  readonly days?: number;
  /** The most owners warmed, the most recently read first; default 200. */
  readonly limit?: number;
  /** Seconds until the jobs are due; default 0. */
  readonly delaySeconds?: number;
}

/** Enqueues a refresh for every owner read lately; returns how many new jobs it enqueued (pending ones are kept). */
export async function warmRecentResultOwners(ctx: JobsContext, input: WarmRecentResultOwnersInput): Promise<number> {
  const owners = await listRecentResultOwners(ctx, { days: input.days, limit: input.limit });
  let enqueued = 0;
  for (const ownerId of owners) {
    const job = await enqueueResultRefresh(ctx, { queue: input.queue, ownerId, delaySeconds: input.delaySeconds ?? 0 });
    if (!job.isDuplicate) enqueued += 1;
  }
  return enqueued;
}
