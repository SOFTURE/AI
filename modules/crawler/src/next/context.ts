// What the adapter hands the server functions: the registered config, the process-wide database handle and the
// wall clock.
import { systemClock, type SoftureConfig } from "@softure-ai/core";
import { getSoftureConfig } from "@softure-ai/core/next";
import { getConfiguredDatabase } from "@softure-ai/db/request";
import type { CrawlerContext } from "../server/context.js";

export async function getCrawlerContext(config: SoftureConfig = getSoftureConfig()): Promise<CrawlerContext> {
  if (config.database === null) {
    throw new Error("@softure-ai/crawler: softure.config.ts has no database; the crawler needs one");
  }
  const { db } = await getConfiguredDatabase(config.database);
  return { db, clock: systemClock, config };
}
