// A source's own state beside its jobs queue: blocks in a row (each one doubles the pause), the last block's reason
// and when the source last gave a page.
import { eq, sql } from "drizzle-orm";
import { sources } from "../schema.js";
import type { CrawlSource } from "../sources.js";
import type { CrawlerContext } from "./context.js";

/**
 * Records a block and returns the pause in seconds: `pauseSeconds` for the first block in a row, twice the previous
 * pause for each further one, at most `maxPauseSeconds`.
 */
export async function recordSourceBlock(ctx: CrawlerContext, source: CrawlSource, reason: string): Promise<number> {
  const now = ctx.clock.now();
  const [row] = await ctx.db
    .insert(sources)
    .values({ name: source.name, consecutiveBlocks: 1, lastBlockReason: reason, lastBlockAt: now, updatedAt: now })
    .onConflictDoUpdate({
      target: sources.name,
      set: { consecutiveBlocks: sql`${sources.consecutiveBlocks} + 1`, lastBlockReason: reason, lastBlockAt: now, updatedAt: now },
    })
    .returning({ consecutiveBlocks: sources.consecutiveBlocks });
  const blocks = row?.consecutiveBlocks ?? 1;
  const seconds = Math.min(source.block.maxPauseSeconds, source.block.pauseSeconds * 2 ** Math.min(blocks - 1, 30));
  await ctx.db
    .update(sources)
    .set({ pausedUntil: new Date(now.getTime() + seconds * 1000) })
    .where(eq(sources.name, source.name));
  return seconds;
}

/** Records a page the source gave: the block streak ends. */
export async function recordSourceSuccess(ctx: CrawlerContext, source: CrawlSource): Promise<void> {
  const now = ctx.clock.now();
  await ctx.db
    .insert(sources)
    .values({ name: source.name, consecutiveBlocks: 0, lastSuccessAt: now, updatedAt: now })
    .onConflictDoUpdate({ target: sources.name, set: { consecutiveBlocks: 0, lastSuccessAt: now, updatedAt: now } });
}

/** Makes sure the source has a row, so the panel lists it before its first fetch. */
export async function ensureSourceRows(ctx: CrawlerContext, names: readonly string[]): Promise<void> {
  if (names.length === 0) return;
  const now = ctx.clock.now();
  await ctx.db
    .insert(sources)
    .values(names.map((name) => ({ name, updatedAt: now })))
    .onConflictDoNothing();
}
