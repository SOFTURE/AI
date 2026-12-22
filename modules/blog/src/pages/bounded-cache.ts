// A small in-process cache for the proxy pieces: entries hold for a TTL, and the map keeps at most
// `maxEntries`, dropping the oldest, so paths a scanner makes up cannot grow the memory.

export interface BoundedCacheOptions {
  readonly ttlMs: number;
  readonly maxEntries: number;
  readonly now: () => number;
}

export interface BoundedCache<T> {
  /** The value under `key` while it holds; `undefined` when there is none or it expired. */
  readonly get: (key: string) => T | undefined;
  readonly set: (key: string, value: T) => void;
  readonly delete: (key: string) => void;
}

export function createBoundedCache<T>({ ttlMs, maxEntries, now }: BoundedCacheOptions): BoundedCache<T> {
  const entries = new Map<string, { readonly value: T; readonly expiresAt: number }>();
  return {
    get: (key) => {
      const entry = entries.get(key);
      return entry !== undefined && entry.expiresAt > now() ? entry.value : undefined;
    },
    set: (key, value) => {
      entries.delete(key);
      if (entries.size >= maxEntries) {
        const oldest = entries.keys().next().value;
        if (oldest !== undefined) entries.delete(oldest);
      }
      entries.set(key, { value, expiresAt: now() + ttlMs });
    },
    delete: (key) => {
      entries.delete(key);
    },
  };
}
