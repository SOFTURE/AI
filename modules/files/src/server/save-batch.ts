// Saving several files of one owner at once (issue #2113): each body streams into storage as `saveFile` streams one,
// then every row goes in with one transaction, one advisory lock, one dedupe read and one quota check for the total.
// All are stored or none: any refusal or failure deletes every blob the batch wrote.
import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { err, isWorkersRuntime, ok, type Err, type Ok } from "@softure-ai/core";
import type { Queryable } from "@softure-ai/db";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { FilesSaveErrorCode, StoredFile } from "../contract.js";
import { files, type FileRow } from "../schema.js";
import type { FileStorage } from "../storage.js";
import { getStorageKey, toStoredFile, type FilesContext } from "./context.js";
import { getFilesOptions } from "./options.js";
import { isLive, sumOwnerBytes } from "./queries.js";
import { deleteBlobQuietly, meterBody, SizeLimitError, validateFields, type Meter, type SaveFileInput, type ValidFields } from "./save.js";
import { hasStorageRoom } from "./storage-room.js";

/** The most files one `saveFiles` call saves: the transaction and the owner's lock stay short. */
export const MAX_SAVE_FILES = 100;

export type SaveFilesResult = Ok<StoredFile[]> | Err<FilesSaveErrorCode>;

interface WrittenBlob {
  readonly id: string;
  readonly storageKey: string;
  readonly size: number;
  readonly sha256: string;
  readonly fields: ValidFields;
}

type BlobsResult = Ok<WrittenBlob[]> | Err<"files.too_large" | "files.quota_exceeded">;

interface StoredBatch {
  readonly files: StoredFile[];
  /** The ids of the rows this batch inserted; a blob of any other id answered a stored copy and goes. */
  readonly insertedIds: ReadonlySet<string>;
}

/**
 * Saves several files of one owner, all or none, answered in the order given; with `dedupe` a copy of stored content
 * (or of an earlier file of the batch) answers that row, as `saveFile` does. Every input is checked before anything
 * is written; files of several owners answer `files.invalid_input`; an empty list answers `[]` without a statement.
 * More than `MAX_SAVE_FILES` inputs is a caller bug and throws. A storage or database failure propagates and keeps
 * nothing of the batch.
 */
export async function saveFiles(ctx: FilesContext, inputs: readonly SaveFileInput[]): Promise<SaveFilesResult> {
  if (inputs.length > MAX_SAVE_FILES) {
    throw new RangeError(`@softure-ai/files: saveFiles saves at most ${String(MAX_SAVE_FILES)} files, got ${String(inputs.length)}`);
  }
  if (inputs.some((input) => input.path !== undefined) && isWorkersRuntime()) {
    throw new Error("@softure-ai/files: saveFiles({ path }) reads the server's disk, which Cloudflare Workers do not have; pass the bytes as body");
  }
  const options = getFilesOptions(ctx.config);
  const now = ctx.clock.now();
  const ownerId = inputs[0]?.ownerId;
  if (ownerId === undefined) return ok([]);
  const checked: ValidFields[] = [];
  for (const input of inputs) {
    if (input.ownerId !== ownerId) return err("files.invalid_input");
    const fields = validateFields(input, now, options.defaultTtlSeconds);
    if (!fields.ok) return fields;
    checked.push(fields.value);
  }
  if (!(await hasStorageRoom(options, 0))) return err("files.storage_full");

  const quota = options.quotaBytesPerOwner;
  const remaining = quota === null ? Infinity : quota - (await sumOwnerBytes(ctx.db, ownerId, now));
  if (remaining < 0) return err("files.quota_exceeded");

  const storageKeys: string[] = [];
  let blobs: BlobsResult;
  try {
    blobs = await writeBlobs({ inputs, checked, storage: options.storage, storageKeys, maxFileBytes: options.maxFileBytes, remaining, isDedupe: options.dedupe });
  } catch (error) {
    await deleteBlobsQuietly(options.storage, storageKeys);
    throw error;
  }
  if (!blobs.ok) {
    await deleteBlobsQuietly(options.storage, storageKeys);
    return blobs;
  }

  let stored: Ok<StoredBatch> | Err<"files.quota_exceeded">;
  try {
    stored = await ctx.db.transaction((tx: Queryable) => insertBatch(tx, { ownerId, blobs: blobs.value, now, quota, isDedupe: options.dedupe }));
  } catch (error) {
    await deleteBlobsQuietly(options.storage, storageKeys);
    throw error;
  }
  if (!stored.ok) {
    await deleteBlobsQuietly(options.storage, storageKeys);
    return stored;
  }
  const { insertedIds } = stored.value;
  await deleteBlobsQuietly(
    options.storage,
    blobs.value.filter((blob) => !insertedIds.has(blob.id)).map((blob) => blob.storageKey),
  );
  return ok(stored.value.files);
}

interface WriteBlobsInput {
  readonly inputs: readonly SaveFileInput[];
  readonly checked: readonly ValidFields[];
  readonly storage: FileStorage;
  /** Filled with every key written to, before its write starts, so the caller can clean up after a throw. */
  readonly storageKeys: string[];
  readonly maxFileBytes: number;
  readonly remaining: number;
  readonly isDedupe: boolean;
}

/**
 * Streams the bodies one after another, each capped at `maxFileBytes` and at the quota left. Without dedupe the
 * batch's own bytes count against the quota as they arrive; with it a copy may answer a stored row, so each file is
 * capped at the quota left before the batch and the transaction checks the exact total.
 */
async function writeBlobs(input: WriteBlobsInput): Promise<BlobsResult> {
  const written: WrittenBlob[] = [];
  let used = 0;
  for (const [index, source] of input.inputs.entries()) {
    const fields = input.checked[index];
    // `checked` holds one entry per input.
    if (fields === undefined) throw new Error("@softure-ai/files: saveFiles lost an input's fields");
    const id = randomUUID();
    const storageKey = getStorageKey(id);
    input.storageKeys.push(storageKey);
    const limit = Math.min(input.maxFileBytes, input.remaining - (input.isDedupe ? 0 : used));
    const meter: Meter = { size: 0, hash: createHash("sha256") };
    try {
      await input.storage.put(meterBody(source.body ?? createReadStream(source.path), limit, meter), storageKey);
    } catch (error) {
      if (error instanceof SizeLimitError) return err(meter.size > input.maxFileBytes ? "files.too_large" : "files.quota_exceeded");
      throw error;
    }
    used += meter.size;
    written.push({ id, storageKey, size: meter.size, sha256: meter.hash.digest("hex"), fields });
  }
  return ok(written);
}

interface InsertBatchInput {
  readonly ownerId: string;
  readonly blobs: readonly WrittenBlob[];
  readonly now: Date;
  readonly quota: number | null;
  readonly isDedupe: boolean;
}

/** The batch's rows under the owner's lock: one dedupe read, one quota read, one insert. */
async function insertBatch(tx: Queryable, input: InsertBatchInput): Promise<Ok<StoredBatch> | Err<"files.quota_exceeded">> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`files:${input.ownerId}`}, 0))`);
  const storedByHash = input.isDedupe ? await findStoredCopies(tx, input) : new Map<string, FileRow>();
  // With dedupe, the first new blob of each content is inserted and later copies answer its row.
  const firstByHash = new Map<string, WrittenBlob>();
  const fresh: WrittenBlob[] = [];
  for (const blob of input.blobs) {
    if (input.isDedupe && (storedByHash.has(blob.sha256) || firstByHash.has(blob.sha256))) continue;
    firstByHash.set(blob.sha256, blob);
    fresh.push(blob);
  }
  const freshBytes = fresh.reduce((total, blob) => total + blob.size, 0);
  if (input.quota !== null && fresh.length > 0 && (await sumOwnerBytes(tx, input.ownerId, input.now)) + freshBytes > input.quota) {
    return err("files.quota_exceeded");
  }
  const inserted =
    fresh.length === 0
      ? []
      : await tx
          .insert(files)
          .values(
            fresh.map((blob) => ({
              id: blob.id,
              ownerId: input.ownerId,
              sha256: blob.sha256,
              size: blob.size,
              ...blob.fields,
              storageKey: blob.storageKey,
              linkGeneration: 1,
              createdAt: input.now,
            })),
          )
          .returning();
  const insertedById = new Map(inserted.map((row) => [row.id, row]));
  const answered = input.blobs.map((blob) => {
    const row = insertedById.get(blob.id) ?? storedByHash.get(blob.sha256) ?? insertedById.get(firstByHash.get(blob.sha256)?.id ?? "");
    // Every blob is either inserted, a copy of a stored row, or a copy of an inserted one.
    if (row === undefined) throw new Error("@softure-ai/files: the batch insert did not return a saved row");
    return toStoredFile(row);
  });
  return ok({ files: answered, insertedIds: new Set(insertedById.keys()) });
}

/** The owner's oldest live file for each of the batch's hashes, in one read. */
async function findStoredCopies(tx: Queryable, input: InsertBatchInput): Promise<Map<string, FileRow>> {
  const hashes = [...new Set(input.blobs.map((blob) => blob.sha256))];
  const rows = await tx
    .select()
    .from(files)
    .where(and(eq(files.ownerId, input.ownerId), inArray(files.sha256, hashes), isLive(input.now)))
    .orderBy(asc(files.createdAt), asc(files.id));
  const byHash = new Map<string, FileRow>();
  for (const row of rows) if (!byHash.has(row.sha256)) byHash.set(row.sha256, row);
  return byHash;
}

async function deleteBlobsQuietly(storage: FileStorage, keys: readonly string[]): Promise<void> {
  for (const key of keys) await deleteBlobQuietly(storage, key);
}
