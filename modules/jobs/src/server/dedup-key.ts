// Dedup keys built from a list: readable while they fit, a sha256 of the list when they would pass the limit, so a key
// made of many ids never trips enqueueJob's length check.
import { createHash } from "node:crypto";

/** The most characters `enqueueJob` takes in a `dedupKey`. */
export const MAX_DEDUP_KEY_LENGTH = 200;
const SHA256_HEX_LENGTH = 64;
/** The room `:<sha256>` takes after the prefix. */
const HASH_SUFFIX_LENGTH = SHA256_HEX_LENGTH + 1;

/** One part of a dedup key: an id, a word or a finite number. */
export type DedupKeyPart = string | number;

export interface BuildDedupKeyOptions {
  /**
   * The most characters the key may have, when a caller adds its own prefix before `enqueueJob` (e.g. an operation's
   * owner prefix leaves 150): 1 to 200, default 200, and at least the prefix plus 65 for the hash.
   */
  readonly maxLength?: number;
}

/**
 * Builds a dedup key from a prefix and parts: `<prefix>:<parts joined by ":">` while that fits in `maxLength` (200 by
 * default; so an existing short key keeps its value), otherwise `<prefix>:<sha256 of the parts as JSON, hex>`, the
 * prefix plus 65 characters for any number of parts. The same prefix and parts give the same key; another order gives
 * another key.
 *
 *   enqueueJob(ctx, { queue: "reel.add-clips", payload, dedupKey: buildDedupKey("add-clips", [reelId, clipIds.join(",")]) });
 *
 * Throws on a `maxLength` out of range, an empty prefix or one that leaves no room for the hash (at most 135 characters
 * at the default length), an empty part or a number that is not finite: a bug in the caller.
 */
export function buildDedupKey(prefix: string, parts: readonly DedupKeyPart[], options: BuildDedupKeyOptions = {}): string {
  const maxLength = options.maxLength ?? MAX_DEDUP_KEY_LENGTH;
  checkMaxLength(maxLength);
  checkPrefix(prefix, maxLength);
  parts.forEach(checkPart);
  const readable = parts.length === 0 ? prefix : `${prefix}:${parts.map(String).join(":")}`;
  if (readable.length <= maxLength) return readable;
  return `${prefix}:${hashDedupValue(parts)}`;
}

/**
 * The sha256 (hex, 64 characters) of a JSON value, for a key part that stands for a whole input (an ordered list with
 * its options): `buildDedupKey("voiceover-join", [reelId, hashDedupValue({ assetIds, gapSeconds })])`. Key order in
 * objects counts, so build the value the same way every time.
 */
export function hashDedupValue(value: unknown): string {
  const json = JSON.stringify(value);
  if (json === undefined) throw new TypeError("@softure-ai/jobs: hashDedupValue needs a JSON value");
  return createHash("sha256").update(json).digest("hex");
}

function checkMaxLength(maxLength: number): void {
  if (!Number.isInteger(maxLength) || maxLength < 1 || maxLength > MAX_DEDUP_KEY_LENGTH) {
    throw new RangeError(`@softure-ai/jobs: a dedup key maxLength must be an integer from 1 to ${String(MAX_DEDUP_KEY_LENGTH)}`);
  }
}

function checkPrefix(prefix: string, maxLength: number): void {
  const maxPrefix = maxLength - HASH_SUFFIX_LENGTH;
  if (prefix.length === 0 || prefix.length > maxPrefix) {
    throw new RangeError(`@softure-ai/jobs: a dedup key prefix must have 1 to ${String(Math.max(maxPrefix, 0))} characters`);
  }
}

function checkPart(part: DedupKeyPart, index: number): void {
  if (typeof part === "number" && !Number.isFinite(part)) {
    throw new RangeError(`@softure-ai/jobs: dedup key part ${String(index)} must be a finite number`);
  }
  if (part === "") throw new RangeError(`@softure-ai/jobs: dedup key part ${String(index)} must not be empty`);
}
