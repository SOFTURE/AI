// The admin page's data: every source with its queue's pause and depth (from jobs), its block streak and last
// success, its tasks by status, and the newest snapshots.
import { getQueueStats } from "@softure-ai/jobs/server";
import { count } from "drizzle-orm";
import { CRAWL_TASK_STATUSES, type CrawlTaskStatus } from "../contract.js";
import { sources as sourceTable, tasks } from "../schema.js";
import type { CrawlSources } from "../sources.js";
import type { CrawlerContext } from "./context.js";
import { listRecentSnapshots } from "./snapshots.js";

export type CrawlSourceState = "running" | "paused" | "idle";

export interface CrawlSourceOverview {
  readonly name: string;
  readonly queue: string;
  readonly fetcher: "http" | "browser";
  /** `paused`: its queue is paused (a block, the hourly cap, an operator); `running`: jobs waiting or at work; else `idle`. */
  readonly state: CrawlSourceState;
  readonly pausedUntil: Date | null;
  /** Why the queue is paused (`crawler.blocked`, `crawler.hourly_limit`, an operator's reason); null when it is not. */
  readonly pauseReason: string | null;
  readonly lastBlockReason: string | null;
  readonly lastBlockAt: Date | null;
  readonly consecutiveBlocks: number;
  readonly lastSuccessAt: Date | null;
  /** Jobs of the queue waiting (pending) and at work (running). */
  readonly queueDepth: { readonly pending: number; readonly running: number };
  readonly tasks: Readonly<Record<CrawlTaskStatus, number>>;
}

export interface CrawlerOverview {
  readonly sources: readonly CrawlSourceOverview[];
  readonly snapshots: Awaited<ReturnType<typeof listRecentSnapshots>>;
}

/** Sources come from the app's definitions, so a source with no task yet is listed too. */
export async function getCrawlerOverview(ctx: CrawlerContext, sources: CrawlSources, options: { readonly snapshots?: number } = {}): Promise<CrawlerOverview> {
  const [stats, states, counts, snapshots] = await Promise.all([
    getQueueStats(ctx),
    ctx.db.select().from(sourceTable),
    ctx.db.select({ source: tasks.source, status: tasks.status, count: count() }).from(tasks).groupBy(tasks.source, tasks.status),
    listRecentSnapshots(ctx, { limit: options.snapshots ?? 20 }),
  ]);
  const result = Object.values(sources).map((source): CrawlSourceOverview => {
    const queue = stats.find((entry) => entry.queue === source.queue);
    const state = states.find((row) => row.name === source.name);
    const byStatus = Object.fromEntries(CRAWL_TASK_STATUSES.map((status) => [status, 0])) as Record<CrawlTaskStatus, number>;
    for (const row of counts) if (row.source === source.name) byStatus[row.status] = row.count;
    const pending = queue?.counts.pending ?? 0;
    const running = queue?.counts.running ?? 0;
    const pause = queue?.pause ?? null;
    return {
      name: source.name,
      queue: source.queue,
      fetcher: source.fetcher,
      state: pause !== null ? "paused" : pending + running > 0 ? "running" : "idle",
      pausedUntil: pause?.until ?? null,
      pauseReason: pause?.reason ?? null,
      lastBlockReason: state?.lastBlockReason ?? null,
      lastBlockAt: state?.lastBlockAt ?? null,
      consecutiveBlocks: state?.consecutiveBlocks ?? 0,
      lastSuccessAt: state?.lastSuccessAt ?? null,
      queueDepth: { pending, running },
      tasks: byStatus,
    };
  });
  return { sources: result, snapshots };
}

