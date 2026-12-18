// The write guard behind `health.lowSpace: "refuse-writes"`: before a save or an upload writes anything, the storage's
// free bytes (when its driver can tell) must still hold the new bytes and `health.minFreeBytes` beside them.
import type { FilesOptions } from "../options.js";

/**
 * Whether the main storage has room for `bytes` more and the floor. A driver without `check`, an unknown free size
 * and a storage that takes no write count as room: the write's own error stays the truer answer there.
 */
export async function hasStorageRoom(options: Pick<FilesOptions, "storage" | "health">, bytes: number): Promise<boolean> {
  const check = await options.storage.check?.();
  if (check?.isWritable !== true || check.freeBytes === null) return true;
  return check.freeBytes - Math.max(0, bytes) >= options.health.minFreeBytes;
}
