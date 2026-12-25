// Dedup keys built from a list: readable while they fit, a sha256 of the list when they would pass the limit, so a key
// made of many ids never trips enqueueJob's length check.
import { createHash } from "node:crypto";

/** The most characters `enqueueJob` takes in a `dedupKey`. */
export const MAX_DEDUP_KEY_LENGTH = 200;
const SHA256_HEX_LENGTH = 64;
/** The longest prefix that still leaves room for `:<sha256>`. */
const MAX_DEDUP_PREFIX_LENGTH = MAX_DEDUP_KEY_LENGTH - SHA256_HEX_LENGTH - 1;

/** One part of a dedup key: an id, a word or a finite number. */
export type DedupKeyPart = string | number;

/**
 * Builds a dedup key from a prefix and parts: `<prefix>:<parts joined by ":">` while that fits in 200 characters (so an
 * existing short key keeps its value), otherwise `<prefix>:<sha256 of the parts as JSON, hex>`, 66 to 200 characters
 * for any number of parts. The same prefix and parts give the same key; another order gives another key.
 *
 *   enqueueJob(ctx, { queue: "reel.add-clips", payload, dedupKey: buildDedupKey("add-clips", [reelId, clipIds.join(",")]) });
 *
 * Throws on an empty or too long prefix (1 to 135 characters), an empty part or a number that is not finite: a bug in
 * the caller.
 */
export function buildDedupKey(prefix: string, parts: readonly DedupKeyPart[]): string {
  checkPrefix(prefix);
  parts.forEach(checkPart);
  const readable = parts.length === 0 ? prefix : `${prefix}:${parts.map(String).join(":")}`;
  if (readable.length <= MAX_DEDUP_KEY_LENGTH) return readable;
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

function checkPrefix(prefix: string): void {
  if (prefix.length === 0 || prefix.length > MAX_DEDUP_PREFIX_LENGTH) {
    throw new RangeError(`@softure-ai/jobs: a dedup key prefix must have 1 to ${String(MAX_DEDUP_PREFIX_LENGTH)} characters`);
  }
}

function checkPart(part: DedupKeyPart, index: number): void {
  if (typeof part === "number" && !Number.isFinite(part)) {
    throw new RangeError(`@softure-ai/jobs: dedup key part ${String(index)} must be a finite number`);
  }
  if (part === "") throw new RangeError(`@softure-ai/jobs: dedup key part ${String(index)} must not be empty`);
}
