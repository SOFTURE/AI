// What every server function receives: the app's config, a database and a clock. The same object works as the
// jobs and files context, so the crawler calls both with it.
import type { ModuleContext } from "@softure-ai/core";
import type { Queryable } from "@softure-ai/db";
import type { CrawlTask } from "../contract.js";
import type { TaskRow } from "../schema.js";

export type CrawlerContext = ModuleContext<Queryable>;

export function toCrawlTask(row: TaskRow): CrawlTask {
  return {
    id: row.id,
    source: row.source,
    url: row.url,
    meta: row.meta,
    status: row.status,
    failures: row.failures,
    transientFailures: row.transientFailures,
    lastError: row.lastError,
    httpStatus: row.httpStatus,
    finalUrl: row.finalUrl,
    snapshotFileId: row.snapshotFileId,
    fetchedAt: row.fetchedAt,
    result: row.result ?? null,
    parseError: row.parseError,
    parsedAt: row.parsedAt,
    createdAt: row.createdAt,
  };
}
