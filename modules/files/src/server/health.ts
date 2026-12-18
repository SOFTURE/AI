// The module's readiness probe for `GET /api/health` of `@softure-ai/ops`: the table answers (`softure migrate`
// ran) and the storage takes a write. Under `health.minFreeBytes` free the app stays healthy by default
// (`health.lowSpace: "refuse-writes"`): saves and uploads are refused instead (`hasStorageRoom`), so a full disk never
// takes the reads down with it. `"unhealthy"` keeps the old answer, `files.storage_low_space`.
import { err, ok, type HealthCheck } from "@softure-ai/core";
import type { Queryable } from "@softure-ai/db";
import { sql } from "drizzle-orm";
import { getFilesOptions } from "./options.js";

export type FilesHealthErrorCode = "files.storage_unwritable" | "files.storage_low_space";

export const checkFilesHealth: HealthCheck = async (context) => {
  // Core types `db` as unknown; the health route passes the @softure-ai/db handle.
  const db = context.db as Queryable;
  await db.execute(sql`select 1 from files.files limit 0`);
  const options = getFilesOptions(context.config);
  const check = await options.storage.check?.();
  if (check === undefined) return ok();
  if (!check.isWritable) return err("files.storage_unwritable");
  if (options.health.lowSpace === "unhealthy" && check.freeBytes !== null && check.freeBytes < options.health.minFreeBytes) {
    return err("files.storage_low_space");
  }
  return ok();
};
