// The options an app passes to `files({ ... })` in softure.config.ts, parsed at startup. The storage driver is an
// object the app builds (`createLocalStorage`, `createS3Storage`); building one touches neither the disk nor the
// network, so `next build` runs without the folder or the bucket's secrets.
import { z } from "zod";
import { isFilesLogger, type FilesLogger } from "./logger.js";
import { isFileStorage, type FileStorage } from "./storage.js";

const MIB = 1024 * 1024;
const DAY_SECONDS = 24 * 60 * 60;

/** A file kind: lowercase letters, digits, `_` and `-`, starting with a letter, at most 32 characters. */
export const FILE_KIND_PATTERN = /^[a-z][a-z0-9_-]{0,31}$/;
/** An allowed upload media type: `type/subtype` or `type/*`, lowercase. */
const CONTENT_TYPE_RULE_PATTERN = /^[a-z0-9][a-z0-9!#$&^_.+-]*\/(\*|[a-z0-9][a-z0-9!#$&^_.+-]*)$/;

/** The kind of a file saved without one. */
export const DEFAULT_FILE_KIND = "file";

export const filesOptionsSchema = z.strictObject({
  /** Where the bytes live: `createLocalStorage({ dir })`, `createS3Storage({ ... })` or `createMemoryStorage()`. */
  storage: z.custom<FileStorage>(isFileStorage, "must be a storage driver such as createLocalStorage({ dir })"),
  /**
   * An optional second storage for files the app keeps but rarely reads (an S3 bucket beside a local disk):
   * `archiveFile` moves a file there, `restoreFile` brings it back, and reads, links and deletes follow the file.
   */
  archive: z.custom<FileStorage>(isFileStorage, "must be a storage driver such as createS3Storage({ ... })").optional(),
  /**
   * Where the upload route logs a chunk it could not store (ERROR) or a body the client cut (INFO):
   * `createLogger("files")` from `@softure-ai/observability`; the console without one.
   */
  logger: z.custom<FilesLogger>(isFilesLogger, "must be a logger with info, warn and error, such as createLogger(\"files\")").optional(),
  /** The largest file `saveFile` accepts. */
  maxFileBytes: z
    .number()
    .int()
    .min(1)
    .max(Number.MAX_SAFE_INTEGER)
    .default(100 * MIB),
  /** The bytes one owner may keep in live files; null: no quota. */
  quotaBytesPerOwner: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER).nullable().default(null),
  /** Saving content an owner already has (same SHA-256) answers the existing file instead of a second copy. */
  dedupe: z.boolean().default(false),
  /** The lifetime of a file saved without `expiresAt` or `ttlSeconds`; null: kept until deleted. */
  defaultTtlSeconds: z
    .number()
    .int()
    .min(60)
    .max(3650 * DAY_SECONDS)
    .nullable()
    .default(null),
  links: z
    .strictObject({
      /** The longest lifetime `createFileLink` grants. */
      maxTtlSeconds: z
        .number()
        .int()
        .min(60)
        .max(365 * DAY_SECONDS)
        .default(7 * DAY_SECONDS),
      /** How a link hands the file over: a download (`attachment`) or shown in the browser (`inline`). */
      disposition: z.enum(["attachment", "inline"]).default("attachment"),
    })
    .default({ maxTtlSeconds: 7 * DAY_SECONDS, disposition: "attachment" }),
  uploads: z
    .strictObject({
      /**
       * The bytes of one upload request: a chunk. Keep it under the edge's body limit (Cloudflare refuses bodies over
       * 100 MB on Free and Pro plans).
       */
      chunkBytes: z
        .number()
        .int()
        .min(1024)
        .max(1024 * MIB)
        .default(64 * MIB),
      /** How long an upload session (and its URL) works; `createUpload` may ask for less. */
      ttlSeconds: z
        .number()
        .int()
        .min(60)
        .max(7 * DAY_SECONDS)
        .default(DAY_SECONDS),
      /** Sessions one owner may have open at once (not finalized, not expired). */
      maxOpenPerOwner: z.number().int().min(1).max(1000).default(20),
      /** The media types an upload may declare (`video/mp4`, `video/*`); null: any. */
      contentTypes: z.array(z.string().regex(CONTENT_TYPE_RULE_PATTERN, "must be type/subtype or type/*")).min(1).nullable().default(null),
    })
    .default({ chunkBytes: 64 * MIB, ttlSeconds: DAY_SECONDS, maxOpenPerOwner: 20, contentTypes: null }),
  health: z
    .strictObject({
      /**
       * The floor of free bytes (when the driver can tell): a save or an upload that would leave less is refused with
       * `files.storage_full` before it writes anything.
       */
      minFreeBytes: z
        .number()
        .int()
        .min(0)
        .max(Number.MAX_SAFE_INTEGER)
        .default(1024 * MIB),
      /**
       * What the health check does under the floor: `"refuse-writes"` (default) stays healthy, so reads keep working
       * while new writes are refused; `"unhealthy"` fails it with `files.storage_low_space`, as before 0.15.0.
       */
      lowSpace: z.enum(["refuse-writes", "unhealthy"]).default("refuse-writes"),
    })
    .default({ minFreeBytes: 1024 * MIB, lowSpace: "refuse-writes" }),
});

export type FilesOptionsInput = z.input<typeof filesOptionsSchema>;
export type FilesOptions = z.output<typeof filesOptionsSchema>;
