// Reading, listing and deleting stored files. Only live files (neither deleted nor expired) are found; an owner
// filter makes another owner's file read as missing.
import { err, errorLogLabel, ok, type Err, type Ok } from "@softure-ai/core";
import { and, desc, eq, inArray, isNull, type SQL } from "drizzle-orm";
import type { ByteRange, FilesLookupErrorCode, StoredFile } from "../contract.js";
import { files, type FileRow } from "../schema.js";
import { toStoredFile, type FilesContext } from "./context.js";
import { getTierStorage } from "./options.js";
import { isLive, sumOwnerBytes } from "./queries.js";

const DEFAULT_LIST_LIMIT = 100;
const MAX_LIST_LIMIT = 1000;

export interface FileLookupOptions {
  /** Only this owner's file; another owner's reads as missing. */
  readonly ownerId?: string;
}

/** The live row with this id, or undefined. Not a uuid reads as missing. */
export async function findLiveRow(ctx: FilesContext, fileId: string, options: FileLookupOptions = {}): Promise<FileRow | undefined> {
  if (!UUID_PATTERN.test(fileId)) return undefined;
  const conditions: SQL[] = [eq(files.id, fileId), isLive(ctx.clock.now())];
  if (options.ownerId !== undefined) conditions.push(eq(files.ownerId, options.ownerId));
  const [row] = await ctx.db
    .select()
    .from(files)
    .where(and(...conditions));
  return row;
}

export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** A live file, or null. */
export async function findFile(ctx: FilesContext, fileId: string, options: FileLookupOptions = {}): Promise<StoredFile | null> {
  const row = await findLiveRow(ctx, fileId, options);
  return row === undefined ? null : toStoredFile(row);
}

/** The most ids one `findFiles` call reads: the statement stays bounded. */
export const MAX_FIND_FILES = 1000;

/**
 * The live files among `ids` in one statement, by id, with `findFile`'s rule: an id that is not live (unknown, another
 * owner's with `ownerId`, deleted, expired, not a uuid) has no entry. Repeated ids are read once; no id sends nothing.
 * More than `MAX_FIND_FILES` ids is a caller bug and throws.
 */
export async function findFiles(ctx: FilesContext, ids: readonly string[], options: FileLookupOptions = {}): Promise<Map<string, StoredFile>> {
  if (ids.length > MAX_FIND_FILES) {
    throw new RangeError(`@softure-ai/files: findFiles reads at most ${String(MAX_FIND_FILES)} ids, got ${String(ids.length)}`);
  }
  const wanted = [...new Set(ids.filter((id) => UUID_PATTERN.test(id)))];
  const found = new Map<string, StoredFile>();
  if (wanted.length === 0) return found;
  const conditions: SQL[] = [inArray(files.id, wanted), isLive(ctx.clock.now())];
  if (options.ownerId !== undefined) conditions.push(eq(files.ownerId, options.ownerId));
  const rows = await ctx.db
    .select()
    .from(files)
    .where(and(...conditions));
  for (const row of rows) found.set(row.id, toStoredFile(row));
  return found;
}

export interface OpenFileOptions extends FileLookupOptions {
  /** Only these bytes; `end` past the file is clipped to its last byte. */
  readonly range?: ByteRange;
}

export interface OpenedFile {
  readonly file: StoredFile;
  readonly body: ReadableStream<Uint8Array>;
  /** The bytes `body` carries; the whole file when no range was asked. */
  readonly range: ByteRange | null;
}

export type OpenFileResult = Ok<OpenedFile> | Err<FilesLookupErrorCode>;

/** A live file's bytes as a stream. A row whose bytes are missing from storage reads as not found (and is logged). */
export async function openFile(ctx: FilesContext, fileId: string, options: OpenFileOptions = {}): Promise<OpenFileResult> {
  const row = await findLiveRow(ctx, fileId, options);
  if (row === undefined) return err("files.not_found");
  const range = options.range === undefined ? null : clipRange(options.range, row.size);
  if (range === false) return err("files.range_not_satisfiable");
  const body = (await getTierStorage(ctx.config, row.tier)?.get(row.storageKey, range ?? undefined)) ?? null;
  if (body === null) {
    console.error(`@softure-ai/files: file ${row.id} has a row but no bytes in storage`);
    return err("files.not_found");
  }
  return ok({ file: toStoredFile(row), body, range });
}

/** The range within a file of `size` bytes, or false when it starts past the end (or is malformed). */
export function clipRange(range: ByteRange, size: number): ByteRange | false {
  const isValid = Number.isSafeInteger(range.start) && Number.isSafeInteger(range.end) && range.start >= 0 && range.end >= range.start;
  if (!isValid || range.start >= size) return false;
  return { start: range.start, end: Math.min(range.end, size - 1) };
}

export interface ListFilesInput {
  readonly ownerId: string;
  readonly kind?: string;
  /** At most this many, newest first; 100 by default, at most 1000. */
  readonly limit?: number;
  readonly offset?: number;
}

/** An owner's live files, newest first. */
export async function listFiles(ctx: FilesContext, input: ListFilesInput): Promise<StoredFile[]> {
  const limit = Math.min(Math.max(Math.trunc(input.limit ?? DEFAULT_LIST_LIMIT), 1), MAX_LIST_LIMIT);
  const offset = Math.max(Math.trunc(input.offset ?? 0), 0);
  const conditions: SQL[] = [eq(files.ownerId, input.ownerId), isLive(ctx.clock.now())];
  if (input.kind !== undefined) conditions.push(eq(files.kind, input.kind));
  const rows = await ctx.db
    .select()
    .from(files)
    .where(and(...conditions))
    .orderBy(desc(files.createdAt), desc(files.id))
    .limit(limit)
    .offset(offset);
  return rows.map(toStoredFile);
}

/** The bytes an owner keeps in live files of the main storage, the figure the quota is checked against. */
export async function getOwnerUsage(ctx: FilesContext, ownerId: string): Promise<number> {
  return sumOwnerBytes(ctx.db, ownerId, ctx.clock.now());
}

export type SetFileExpiryResult = Ok<StoredFile> | Err<"files.not_found">;

export interface SetFileExpiryInput extends FileLookupOptions {
  /**
   * When the file stops being served and `pruneFiles` removes it, after the file was saved (`files_expiry_check`; an
   * earlier date is a caller bug and throws); null keeps it until it is deleted.
   */
  readonly expiresAt: Date | null;
}

/**
 * Changes a live file's expiry: a later date or null keeps it longer, an earlier one (even a past one, though never
 * before the file was saved) lets
 * `pruneFiles` take it sooner. A deleted or expired file reads as missing, so its retention cannot be brought back.
 */
export async function setFileExpiry(ctx: FilesContext, fileId: string, input: SetFileExpiryInput): Promise<SetFileExpiryResult> {
  if (!UUID_PATTERN.test(fileId)) return err("files.not_found");
  const conditions: SQL[] = [eq(files.id, fileId), isLive(ctx.clock.now())];
  if (input.ownerId !== undefined) conditions.push(eq(files.ownerId, input.ownerId));
  const [updated] = await ctx.db
    .update(files)
    .set({ expiresAt: input.expiresAt })
    .where(and(...conditions))
    .returning();
  return updated === undefined ? err("files.not_found") : ok(toStoredFile(updated));
}

export type DeleteFileResult = Ok<undefined> | Err<"files.not_found">;

/**
 * Deletes a file: it stops being found and served at once, its bytes leave storage, then its row goes. When the
 * storage delete fails the row stays marked deleted and `pruneFiles` finishes the job.
 */
export async function deleteFile(ctx: FilesContext, fileId: string, options: FileLookupOptions = {}): Promise<DeleteFileResult> {
  if (!UUID_PATTERN.test(fileId)) return err("files.not_found");
  const conditions: SQL[] = [eq(files.id, fileId), isNull(files.deletedAt)];
  if (options.ownerId !== undefined) conditions.push(eq(files.ownerId, options.ownerId));
  const [marked] = await ctx.db
    .update(files)
    .set({ deletedAt: ctx.clock.now() })
    .where(and(...conditions))
    .returning();
  if (marked === undefined) return err("files.not_found");
  await removeMarkedFile(ctx, marked);
  return ok();
}

/**
 * Removes a deleted or expired file's bytes (from the storage of its tier) and then its row; answers whether both
 * went. An archived file with no archive storage configured keeps its row, so its bytes are not forgotten.
 */
export async function removeMarkedFile(ctx: FilesContext, row: FileRow): Promise<boolean> {
  const storage = getTierStorage(ctx.config, row.tier);
  if (storage === null) {
    console.error(`@softure-ai/files: file ${row.id} is archived but no archive storage is configured, pruneFiles retries`);
    return false;
  }
  try {
    await storage.delete(row.storageKey);
  } catch (error) {
    console.error(`@softure-ai/files: deleting the bytes of file ${row.id} failed, pruneFiles retries: ${errorLogLabel(error)}`);
    return false;
  }
  await ctx.db.delete(files).where(eq(files.id, row.id));
  return true;
}
