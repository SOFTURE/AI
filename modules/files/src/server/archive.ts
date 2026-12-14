// Moving a file between the main storage and the archive storage (`files({ archive })`): a copy first, checked
// against the file's size and SHA-256, then the row's tier changes with a conditional UPDATE, and only then the old
// copy goes. A failed or mismatched copy leaves the file where it was, so a bucket or key mistake never loses bytes.
import { createHash } from "node:crypto";
import { err, errorLogLabel, ok, type Err, type Ok } from "@softure-ai/core";
import { and, eq, isNull } from "drizzle-orm";
import type { FilesArchiveErrorCode, FileTier, StoredFile } from "../contract.js";
import { files, type FileRow } from "../schema.js";
import type { FileBody, FileStorage } from "../storage.js";
import { toStoredFile, type FilesContext } from "./context.js";
import { findLiveRow, type FileLookupOptions } from "./files.js";
import { getFilesOptions } from "./options.js";

export type MoveFileResult = Ok<StoredFile> | Err<"files.not_found" | FilesArchiveErrorCode>;

interface Measured {
  size: number;
  readonly hash: ReturnType<typeof createHash>;
}

/**
 * Moves a live file's bytes to the archive storage. An archived file answers as it is. The archive copy is read back
 * and must answer the file's size and SHA-256 before the row says `archive` and the main copy is deleted.
 */
export async function archiveFile(ctx: FilesContext, fileId: string, options: FileLookupOptions = {}): Promise<MoveFileResult> {
  return moveFile(ctx, fileId, { ...options, to: "archive" });
}

/**
 * Brings an archived file's bytes back to the main storage. A file in the main storage answers as it is. The copy
 * must answer the file's size and SHA-256 before the row says `main` and the archive copy is deleted.
 */
export async function restoreFile(ctx: FilesContext, fileId: string, options: FileLookupOptions = {}): Promise<MoveFileResult> {
  return moveFile(ctx, fileId, { ...options, to: "main" });
}

interface MoveInput extends FileLookupOptions {
  readonly to: FileTier;
}

async function moveFile(ctx: FilesContext, fileId: string, input: MoveInput): Promise<MoveFileResult> {
  const { storage: main, archive } = getFilesOptions(ctx.config);
  if (archive === undefined) return err("files.archive_not_configured");
  const row = await findLiveRow(ctx, fileId, input);
  if (row === undefined) return err("files.not_found");
  if (row.tier === input.to) return ok(toStoredFile(row));
  const [source, target] = input.to === "archive" ? [main, archive] : [archive, main];
  const copied = await copyChecked(row, source, target);
  if (!copied) return err("files.archive_failed");
  const [moved] = await ctx.db
    .update(files)
    .set({ tier: input.to })
    .where(and(eq(files.id, row.id), eq(files.tier, row.tier), isNull(files.deletedAt)))
    .returning();
  if (moved === undefined) return settleLostRace(ctx, row, { to: input.to, target });
  await deleteQuietly(source, row, `the ${row.tier} copy after the move to ${input.to}`);
  return ok(toStoredFile(moved));
}

/**
 * The row changed between the copy and the UPDATE: another move of the same file finished first (the copy it made is
 * the one now named, so ours is left as it is) or the file was deleted (our copy is removed, nothing names it).
 */
async function settleLostRace(ctx: FilesContext, row: FileRow, input: { readonly to: FileTier; readonly target: FileStorage }): Promise<MoveFileResult> {
  const [current] = await ctx.db.select().from(files).where(eq(files.id, row.id));
  if (current !== undefined && current.deletedAt === null && current.tier === input.to) return ok(toStoredFile(current));
  await deleteQuietly(input.target, row, `the ${input.to} copy of a file deleted during its move`);
  return err("files.not_found");
}

/** Copies the file's bytes from `source` to `target` and checks the target's copy; a bad copy is deleted. */
async function copyChecked(row: FileRow, source: FileStorage, target: FileStorage): Promise<boolean> {
  try {
    const body = await source.get(row.storageKey);
    if (body === null) {
      console.error(`@softure-ai/files: file ${row.id} has a row but no bytes in its ${row.tier} storage`);
      return false;
    }
    await target.put(body, row.storageKey);
    if (await isSameContent(row, target)) return true;
    console.error(`@softure-ai/files: the copy of file ${row.id} does not match its size and SHA-256`);
  } catch (error) {
    console.error(`@softure-ai/files: copying file ${row.id} from its ${row.tier} storage failed: ${errorLogLabel(error)}`);
  }
  await deleteQuietly(target, row, "a failed copy");
  return false;
}

/** Whether the stored object answers the row's size and SHA-256, read back in full. */
async function isSameContent(row: FileRow, storage: FileStorage): Promise<boolean> {
  const head = await storage.head(row.storageKey);
  if (head?.size !== row.size) return false;
  const body = await storage.get(row.storageKey);
  if (body === null) return false;
  const measured: Measured = { size: 0, hash: createHash("sha256") };
  for await (const chunk of body as FileBody) {
    measured.size += chunk.byteLength;
    measured.hash.update(chunk);
  }
  return measured.size === row.size && measured.hash.digest("hex") === row.sha256;
}

/** Deletes an object that no row names any more; a failure is logged, the bytes are left behind. */
async function deleteQuietly(storage: FileStorage, row: FileRow, what: string): Promise<void> {
  try {
    await storage.delete(row.storageKey);
  } catch (error) {
    console.error(`@softure-ai/files: deleting ${what} of file ${row.id} failed: ${errorLogLabel(error)}`);
  }
}
