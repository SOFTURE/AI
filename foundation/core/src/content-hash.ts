import { toContentKey } from "./content-key.js";
import { sha256Hex } from "./sha256.js";

/**
 * A short, stable name for a value's content: the SHA-256 (64 hex digits) of the canonical form `memoizeByContent`
 * keys by. Two values with equal content built apart give one hash, whatever their key order, so one name can address
 * the same state in the request process, in a worker and in a table. It accepts primitives, arrays, `Date`s and plain
 * objects, and throws a `TypeError` on anything else (a function, a `Map`, a class instance, a cycle).
 */
export function contentHash(value: unknown): string {
  return sha256Hex(toContentKey(value, "contentHash: the value"));
}
