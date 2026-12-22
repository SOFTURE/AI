// A small in-process cache for the proxy pieces: entries hold for a TTL, and the map keeps at most
// `maxEntries`, dropping the oldest, so paths a scanner makes up cannot grow the memory. Every cache is
// registered process-wide, so the refresh route clears them all (`clearBlogProxyCaches`): the proxy and
// the route are bundled apart, so the registry lives on `globalThis`, not in this module.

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

const REGISTRY_KEY = Symbol.for("@softure-ai/blog/proxy-caches");

function getRegistry(): Set<() => void> {
  const holder = globalThis as { [REGISTRY_KEY]?: Set<() => void> };
  holder[REGISTRY_KEY] ??= new Set();
  return holder[REGISTRY_KEY];
}

/** Empties every proxy cache in this process: the next request reads the tables again. */
export function clearBlogProxyCaches(): void {
  for (const clear of getRegistry()) clear();
}

export function createBoundedCache<T>({ ttlMs, maxEntries, now }: BoundedCacheOptions): BoundedCache<T> {
  const entries = new Map<string, { readonly value: T; readonly expiresAt: number }>();
  getRegistry().add(() => {
    entries.clear();
  });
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
