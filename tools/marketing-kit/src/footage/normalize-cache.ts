import { createHash } from "node:crypto";
import { copyFileSync, existsSync, linkSync, mkdirSync, renameSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";

import type { FootageClip } from "./film.js";
import type { Frame } from "./normalize.js";
import type { TempoStretch } from "./tempo.js";

/**
 * The normalized clips shared across films: a clip normalized once is reused by every later film that takes the same
 * source bytes with the same trim, fit and frame, instead of running ffmpeg on it again (a phone clip takes minutes).
 * The entry is named by the source's SHA-256 and those settings (`getNormalizedCacheKey`), so a changed file or a
 * changed setting never meets a stale entry. The encoder (`NormalizeEncoder`) is left out, as it is from the build's
 * own stamp: a faster preset only makes bigger files of the same picture.
 *
 * An entry is a hard link where the folders share a file system (no second copy on disk, and removing a build keeps
 * the entry), a copy where they do not. It is written under a temporary name and renamed into place, so a run cut
 * short never leaves a partial entry. The app owns the folder and its lifetime: it removes an entry with the clip it
 * was made from.
 */

/** What a normalized clip is made from. */
export interface NormalizedCacheKeyParts {
  /** The normalized format's version (the pipeline's `NORMALIZE_VERSION`), so an older entry is never reused. */
  readonly version: number;
  /** The SHA-256 of the source's bytes (`hashFile`). */
  readonly sha256: string;
  readonly trim: FootageClip["trim"];
  readonly fit: FootageClip["fit"];
  readonly frame: Frame;
  /** The clip's tempo (`FootageClip.tempo`); absent or 1 keys the entry as before tempo existed. */
  readonly tempo?: number;
  /**
   * How a clip with a tempo had its sound stretched (`CLIP_TEMPO_STRETCH`): keyed with the tempo, so entries
   * stretched another way are made again; ignored at tempo 1.
   */
  readonly stretch?: TempoStretch;
}

/** The entry's key: the first 32 hex digits of the SHA-256 of the parts as JSON (a tempo other than 1 among them). */
export function getNormalizedCacheKey(parts: NormalizedCacheKeyParts): string {
  const { version, sha256, trim, fit, frame } = parts;
  const tempo = parts.tempo === undefined || parts.tempo === 1 ? {} : { tempo: parts.tempo, ...(parts.stretch === undefined ? {} : { stretch: parts.stretch }) };
  return createHash("sha256")
    .update(JSON.stringify({ kind: "normalized", version, sha256, trim, fit, frame: { width: frame.width, height: frame.height }, ...tempo }))
    .digest("hex")
    .slice(0, 32);
}

/** Where the entry of `key` lives in `dir`. */
export function getNormalizedCachePath(dir: string, key: string): string {
  return join(/* turbopackIgnore: true */ dir, `${key}.normalized.mp4`);
}

function isCrossDevice(error: unknown): boolean {
  if (!(error instanceof Error) || !("code" in error)) return false;
  // EXDEV: another file system; EPERM/ENOTSUP: a file system without hard links.
  return error.code === "EXDEV" || error.code === "EPERM" || error.code === "ENOTSUP";
}

/** Links `from` to `to` (replacing it), or copies it where a link cannot be made. */
function linkOrCopy(from: string, to: string): void {
  rmSync(to, { force: true });
  try {
    linkSync(from, to);
  } catch (error) {
    if (!isCrossDevice(error)) throw error;
    copyFileSync(from, to);
  }
}

/** Puts the cached entry at `output`; false (nothing written) when the cache has none. */
export function restoreNormalizedClip(cachePath: string, output: string): boolean {
  if (!existsSync(cachePath)) return false;
  mkdirSync(dirname(output), { recursive: true });
  linkOrCopy(cachePath, output);
  return true;
}

/** Stores the normalized `file` as the entry at `cachePath`: under a temporary name first, then renamed into place. */
export function storeNormalizedClip(file: string, cachePath: string): void {
  mkdirSync(dirname(cachePath), { recursive: true });
  const part = `${cachePath}.${String(process.pid)}.part`;
  try {
    linkOrCopy(file, part);
    renameSync(part, cachePath);
  } finally {
    rmSync(part, { force: true });
  }
}
