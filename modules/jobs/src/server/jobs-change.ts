// Whether the queue changed, for a screen that shows work in progress: one aggregate query, a short version that moves
// on every change of a job's state and nothing else, and the count of jobs at work. A lease renewal moves `updated_at`
// of a running job, so the version is built from the counts and the times that only a real change moves; pruning
// old rows leaves the newest times and the active counts alone.
import { sql } from "drizzle-orm";
import type { JobsChange } from "../contract.js";
import { jobs } from "../schema.js";
import type { JobsContext } from "./context.js";

/** The newest value of a time column in epoch milliseconds, as text; an empty string when the table has none. */
function newest(column: typeof jobs.createdAt | typeof jobs.claimedAt | typeof jobs.progressAt | typeof jobs.cancelRequestedAt | typeof jobs.finishedAt) {
  return sql`coalesce(floor(extract(epoch from max(${column})) * 1000)::bigint::text, '')`;
}

/**
 * The queue's state in one query: `version` changes when a job is enqueued, claimed, reports progress, is asked to
 * stop, ends, or goes back to waiting for a retry; `active` counts running jobs and pending ones that are due.
 */
export async function getJobsChange(ctx: JobsContext): Promise<JobsChange> {
  const now = ctx.clock.now();
  const [row] = await ctx.db
    .select({
      version: sql<string>`concat_ws(':',
        count(*) filter (where ${jobs.status} = 'pending'),
        count(*) filter (where ${jobs.status} = 'running'),
        ${newest(jobs.createdAt)},
        ${newest(jobs.claimedAt)},
        ${newest(jobs.progressAt)},
        ${newest(jobs.cancelRequestedAt)},
        ${newest(jobs.finishedAt)})`,
      active: sql<number>`count(*) filter (where ${jobs.status} = 'running' or (${jobs.status} = 'pending' and ${jobs.runAt} <= ${now}))`.mapWith(Number),
    })
    .from(jobs);
  // An aggregate without GROUP BY always answers one row.
  return { version: row?.version ?? "", active: row?.active ?? 0 };
}
