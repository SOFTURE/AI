import { createHash } from "node:crypto";
import { copyFileSync, linkSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

import { hashFile } from "./cache.js";

/**
 * Work a later run may take from an earlier one: a step whose command and whose input files' bytes are the same wrote
 * the same output, so it is not run again. A key is always content (arguments, SHA-256 of files), never a time, a
 * date or a size. Outputs are written under a temporary name and renamed, so a run cut short leaves nothing a later
 * run would take.
 */

/** The SHA-256 of files' bytes, each path read once for as long as the hasher lives (one run). */
export interface FileHasher {
  /** The file's SHA-256; rejects when it cannot be read. */
  hash(path: string): Promise<string>;
  /** How many files were read so far. */
  readonly reads: number;
}

/**
 * A hasher over `read` (the file's SHA-256 by default). `vouched` names files whose content the caller already has a
 * key of (by path): such a file is never read, and its key stands in for its hash. A vouched key must be made from
 * content alone (a normalized clip's cache key: its source's SHA-256 and the settings it was made with).
 */
export function createFileHasher(read: (path: string) => Promise<string> = hashFile, vouched: Readonly<Record<string, string>> = {}): FileHasher {
  const known = new Map<string, Promise<string>>(Object.entries(vouched).map(([path, key]) => [path, Promise.resolve(`vouched:${key}`)]));
  let reads = 0;
  return {
    hash(path) {
      let hashed = known.get(path);
      if (hashed === undefined) {
        reads += 1;
        hashed = read(path);
        known.set(path, hashed);
      }
      return hashed;
    },
    get reads() {
      return reads;
    },
  };
}

/** A key of kept work: the first 32 hex digits of the SHA-256 of the parts as JSON. */
export function getKeptKey(parts: unknown): string {
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 32);
}

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    // Not there (or not readable): not a file to key by its bytes.
    return false;
  }
}

/**
 * The key of one ffmpeg command: its arguments (`output` replaced by a fixed word, so the name it writes to does not
 * count) and the SHA-256 of every file it reads with `-i`, resolved by `resolve` (the run's working folder). An `-i`
 * that is not a file (a lavfi source) counts by its text alone.
 */
export async function getCommandKey(input: { args: readonly string[]; output?: string; resolve?: (path: string) => string; hasher: FileHasher; kind: string }): Promise<string> {
  const resolvePath = input.resolve ?? ((path: string) => path);
  const args = input.args.map((arg) => (input.output !== undefined && arg === input.output ? "<output>" : arg));
  const files: string[] = [];
  for (const [index, arg] of input.args.entries()) {
    if (input.args[index - 1] !== "-i") continue;
    const path = resolvePath(arg);
    if (isFile(path)) files.push(await input.hasher.hash(path));
  }
  return getKeptKey({ kind: input.kind, args, files });
}

/** The value of the note at `file` when it was written for `key`; null otherwise (no note, another key, unreadable). */
export function readKeptNote(file: string, key: string): unknown {
  try {
    const note = JSON.parse(readFileSync(file, "utf8")) as unknown;
    if (typeof note !== "object" || note === null || !("key" in note) || note.key !== key || !("value" in note)) return null;
    return note.value;
  } catch {
    // No note yet, or one cut short: the work is done again.
    return null;
  }
}

/** Writes the note for `key` at `file`: under a temporary name, then renamed into place. */
export function writeKeptNote(file: string, key: string, value: unknown): void {
  mkdirSync(dirname(file), { recursive: true });
  const part = `${file}.${String(process.pid)}.part`;
  try {
    writeFileSync(part, JSON.stringify({ key, value }));
    renameSync(part, file);
  } finally {
    rmSync(part, { force: true });
  }
}

function isCrossDevice(error: unknown): boolean {
  if (!(error instanceof Error) || !("code" in error)) return false;
  // EXDEV: another file system; EPERM/ENOTSUP: a file system without hard links.
  return error.code === "EXDEV" || error.code === "EPERM" || error.code === "ENOTSUP";
}

/**
 * `writeKeptNote` for a note that only saves work: a note that cannot be written (a full disk, a folder that cannot
 * be written) is removed instead, so the step it would have saved runs again next time. Answers whether it was kept.
 */
export function tryWriteKeptNote(file: string, key: string, value: unknown): boolean {
  try {
    writeKeptNote(file, key, value);
    return true;
  } catch {
    try {
      rmSync(file, { force: true });
    } catch {
      // Nothing can be written or removed there; the note's own key and the kept file's check still guard a read.
    }
    return false;
  }
}

/** Puts the kept file `from` at `to` (replacing it): a hard link, or a copy where a link cannot be made. */
export function placeKeptFile(from: string, to: string): void {
  mkdirSync(dirname(to), { recursive: true });
  rmSync(to, { force: true });
  try {
    linkSync(from, to);
  } catch (error) {
    if (!isCrossDevice(error)) throw error;
    copyFileSync(from, to);
  }
}

/** Whether `file` is there to take: a file with bytes in it. */
export function hasKeptFile(file: string): boolean {
  try {
    const stats = statSync(file);
    return stats.isFile() && stats.size > 0;
  } catch {
    // Not there (or not readable): nothing to take.
    return false;
  }
}
