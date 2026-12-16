// What the adapter hands the server functions: the registered config, the process-wide database handle and the
// wall clock.
import { systemClock, type SoftureConfig } from "@softure-ai/core";
import { getSoftureConfig } from "@softure-ai/core/next";
import { getConfiguredDatabase } from "@softure-ai/db/request";
import type { DraftsContext } from "../server/options.js";

export async function getDraftsContext(config: SoftureConfig = getSoftureConfig()): Promise<DraftsContext> {
  if (config.database === null) {
    throw new Error("@softure-ai/drafts: softure.config.ts has no database; drafts needs one");
  }
  const { db } = await getConfiguredDatabase(config.database);
  return { db, clock: systemClock, config };
}
