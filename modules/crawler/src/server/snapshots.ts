// Snapshots: every fetched page gzipped into `files` (kind `crawler-snapshot`, owner `crawler:<source>`, expiry from
// `snapshots.ttlSeconds`), deduplicated by the SHA-256 of the page within its source, and read back for a re-parse.
import { createHash } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";
import { err, ok, type Err, type Ok } from "@softure-ai/core";
import { findFile, openFile, saveFile, setFileExpiry } from "@softure-ai/files/server";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { tasks } from "../schema.js";
import type { CrawlerContext } from "./context.js";
import { getCrawlerOptions } from "./options.js";

export const SNAPSHOT_KIND = "crawler-snapshot";

export interface StoredSnapshot {
  readonly fileId: string;
  readonly sha256: string;
  /** True when a live snapshot of the same content was reused (its expiry moved forward). */
  readonly isReused: boolean;
}

export function getSnapshotOwner(source: string): string {
  return `crawler:${source}`;
}

export function hashPage(html: string): string {
  return createHash("sha256").update(html, "utf8").digest("hex");
}

/**
 * Stores `html` for `source`. A live snapshot of the same source with the same content is reused and kept for another
 * `ttlSeconds`; otherwise a new gzipped file is saved. `files` refusals come back as `crawler.snapshot_failed`.
 */
export async function storeSnapshot(ctx: CrawlerContext, input: { readonly source: string; readonly html: string }): Promise<Ok<StoredSnapshot> | Err<"crawler.snapshot_failed">> {
  const sha256 = hashPage(input.html);
  const { ttlSeconds } = getCrawlerOptions(ctx.config).snapshots;
  const expiresAt = new Date(ctx.clock.now().getTime() + ttlSeconds * 1000);
  const owner = getSnapshotOwner(input.source);
  const candidates = await ctx.db
    .selectDistinct({ fileId: tasks.snapshotFileId })
    .from(tasks)
    .where(and(eq(tasks.source, input.source), eq(tasks.contentSha256, sha256), isNotNull(tasks.snapshotFileId)))
    .limit(5);
  for (const { fileId } of candidates) {
    if (fileId === null) continue;
    const kept = await setFileExpiry(ctx, fileId, { ownerId: owner, expiresAt });
    if (kept.ok) return ok({ fileId, sha256, isReused: true });
  }
  const body = gzipSync(Buffer.from(input.html, "utf8"));
  const saved = await saveFile(ctx, {
    ownerId: owner,
    body: toAsyncBody(new Uint8Array(body)),
    name: `${sha256}.html.gz`,
    contentType: "application/gzip",
    kind: SNAPSHOT_KIND,
    expiresAt,
  });
  if (!saved.ok) return err("crawler.snapshot_failed");
  return ok({ fileId: saved.value.id, sha256, isReused: false });
}

/** The HTML of a live snapshot, or null when it expired or was deleted. */
export async function readSnapshot(ctx: CrawlerContext, input: { readonly source: string; readonly fileId: string }): Promise<string | null> {
  const opened = await openFile(ctx, input.fileId, { ownerId: getSnapshotOwner(input.source) });
  if (!opened.ok) return null;
  const chunks: Uint8Array[] = [];
  for await (const chunk of opened.value.body) chunks.push(chunk);
  return gunzipSync(Buffer.concat(chunks)).toString("utf8");
}

/** Whether a snapshot is still live. */
export async function isSnapshotLive(ctx: CrawlerContext, input: { readonly source: string; readonly fileId: string }): Promise<boolean> {
  return (await findFile(ctx, input.fileId, { ownerId: getSnapshotOwner(input.source) })) !== null;
}

/** The newest snapshots of a source (task, file, fetch time), for the panel. */
export async function listRecentSnapshots(ctx: CrawlerContext, input: { readonly source?: string; readonly limit?: number } = {}) {
  const conditions = [isNotNull(tasks.snapshotFileId), isNotNull(tasks.fetchedAt)];
  if (input.source !== undefined) conditions.push(eq(tasks.source, input.source));
  return ctx.db
    .select({ taskId: tasks.id, source: tasks.source, url: tasks.url, fileId: tasks.snapshotFileId, fetchedAt: tasks.fetchedAt, status: tasks.status, parseError: tasks.parseError })
    .from(tasks)
    .where(and(...conditions))
    .orderBy(desc(tasks.fetchedAt))
    .limit(Math.min(Math.max(input.limit ?? 20, 1), 200));
}

async function* toAsyncBody(bytes: Uint8Array): AsyncGenerator<Uint8Array> {
  yield await Promise.resolve(bytes);
}
