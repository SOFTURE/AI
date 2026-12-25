// A result cache addressed by a state key the app builds (for example `contentHash([ownerId, day, input])`). The key is
// the whole invalidation: a write changes the input, so the old state is never asked for again and nothing is purged.
// A state holds named parts; a request computes only the parts the state lacks. Values are promises, so concurrent
// requests share one computation, and a rejected one is dropped. States and the parts of one state go least recently
// used first. An optional second level (a table, a shared cache) is asked once per request for the missing parts and
// told once about the parts the request computed.

/** Where a state lives: the app's key, plus the owner and day a second-level store may need to file it. */
export interface StateAddress {
  /** The state's name, such as a `contentHash` of everything its parts are computed from. */
  readonly key: string;
  /** Whose state it is. Two owners never share an entry, even under the same key. */
  readonly owner?: string;
  /** A calendar day the store can prune by. It does not tell states apart. */
  readonly day?: string;
}

/** A second-level store: one call per request each way. */
export interface StateCacheStore {
  /** The stored values of `parts`. A part absent from the map is a miss; a present `null` is a hit. */
  read(state: StateAddress, parts: readonly string[]): Promise<ReadonlyMap<string, unknown>>;
  /** Keeps the parts one request computed. */
  write(state: StateAddress, entries: ReadonlyMap<string, unknown>): Promise<void>;
}

/** What failed when a store call failed. */
export interface StateStoreFailure {
  readonly operation: "read" | "write";
  readonly state: StateAddress;
}

export interface StateCacheOptions {
  /** The most states kept in memory; the least recently used one goes first. */
  readonly maxStates: number;
  /** The most parts kept per state, so a visitor trying variants cannot grow one state without bound. */
  readonly maxResultsPerState: number;
  /** The second level. Left out: the one `setStateCacheStore` installed, if any. `null`: none. */
  readonly store?: StateCacheStore | null;
  /**
   * Hears a failed store call. A failed read counts as a miss for every part and a failed write keeps the parts in
   * memory: the store is a cache, so a request never fails because of it. Left out: `console.error`.
   */
  readonly onStoreError?: (error: unknown, failure: StateStoreFailure) => void;
}

/** The parts one request asks for, each with the function that computes it on a miss. */
export type StatePartComputers = Readonly<Record<string, () => unknown>>;

/** The values of the parts a request asked for, by name. */
export type StatePartValues<Parts extends StatePartComputers> = { -readonly [Name in keyof Parts]: Awaited<ReturnType<Parts[Name]>> };

export interface StateCache {
  /** The values of `parts` for `state`, computing only the ones neither memory nor the store holds. */
  getParts<Parts extends StatePartComputers>(state: string | StateAddress, parts: Parts): Promise<StatePartValues<Parts>>;
  /** One part of `state`, computed by `compute` on a miss. */
  getPart<Value>(state: string | StateAddress, part: string, compute: () => Value): Promise<Awaited<Value>>;
  /** Empties the memory level. The store keeps its rows. */
  clear(): void;
}

const STORE_KEY = Symbol.for("@softure-ai/core/state-cache-store");

type StoreHost = Record<typeof STORE_KEY, StateCacheStore | null | undefined>;

// On `globalThis`, not in this module: a Next server can hand each route its own instance of a module, and a store
// installed in `instrumentation.ts` must be the one every route sees.
const host = globalThis as unknown as StoreHost;

/** Installs the second-level store every state cache without its own `store` option uses; `null` removes it. */
export function setStateCacheStore(store: StateCacheStore | null): void {
  host[STORE_KEY] = store;
}

/** The installed second-level store, or `null`. */
export function getStateCacheStore(): StateCacheStore | null {
  return host[STORE_KEY] ?? null;
}

const NOTHING_STORED: ReadonlyMap<string, unknown> = new Map();

interface PartOutcome {
  readonly value: unknown;
  readonly isStored: boolean;
}

type StateParts = Map<string, Promise<unknown>>;

/**
 * A cache of states and their named parts. Throws a `RangeError` for a limit that is not a positive whole number;
 * a request whose state key is empty rejects with a `TypeError`.
 */
export function createStateCache(options: StateCacheOptions): StateCache {
  const { maxStates, maxResultsPerState } = options;
  assertLimit("maxStates", maxStates);
  assertLimit("maxResultsPerState", maxResultsPerState);
  const states = new Map<string, StateParts>();

  const reportStoreError = (error: unknown, failure: StateStoreFailure): void => {
    if (options.onStoreError !== undefined) {
      options.onStoreError(error, failure);
      return;
    }
    console.error(`createStateCache: the store ${failure.operation} failed for state ${JSON.stringify(failure.state.key)}`, error);
  };

  const touchState = (address: StateAddress): StateParts => {
    const identity = JSON.stringify([address.owner ?? null, address.key]);
    const parts = states.get(identity) ?? new Map<string, Promise<unknown>>();
    states.delete(identity);
    states.set(identity, parts);
    if (states.size > maxStates) {
      const oldest = states.keys().next();
      if (oldest.done !== true) states.delete(oldest.value);
    }
    return parts;
  };

  const remember = (parts: StateParts, name: string, value: Promise<unknown>): void => {
    parts.set(name, value);
    if (parts.size > maxResultsPerState) {
      const oldest = parts.keys().next();
      if (oldest.done !== true) parts.delete(oldest.value);
    }
    value.catch(() => {
      if (parts.get(name) === value) parts.delete(name);
    });
  };

  const readStore = (store: StateCacheStore, address: StateAddress, names: readonly string[]): Promise<ReadonlyMap<string, unknown>> => {
    const onFailure = (error: unknown): ReadonlyMap<string, unknown> => {
      reportStoreError(error, { operation: "read", state: address });
      return NOTHING_STORED;
    };
    try {
      return store.read(address, [...names]).then((found) => found, onFailure);
    } catch (error) {
      return Promise.resolve(onFailure(error));
    }
  };

  const writeStore = (store: StateCacheStore, address: StateAddress, outcomes: readonly Promise<PartOutcome>[], names: readonly string[]): void => {
    void Promise.allSettled(outcomes).then(async (settled) => {
      const entries = new Map<string, unknown>();
      settled.forEach((result, index) => {
        if (result.status === "fulfilled" && !result.value.isStored) entries.set(names[index] as string, result.value.value);
      });
      if (entries.size === 0) return;
      try {
        await store.write(address, entries);
      } catch (error) {
        reportStoreError(error, { operation: "write", state: address });
      }
    });
  };

  /** Starts every missing part at once, so a concurrent request for one of them finds it in flight. */
  const startParts = (
    address: StateAddress,
    parts: StateParts,
    names: readonly string[],
    computers: StatePartComputers,
  ): Promise<unknown>[] => {
    const store = options.store === undefined ? getStateCacheStore() : options.store;
    const found = store === null ? null : readStore(store, address, names);
    const outcomes = names.map((name): Promise<PartOutcome> => {
      const compute = computers[name] as () => unknown;
      const computeOutcome = (): Promise<PartOutcome> => invoke(compute).then((value) => ({ value, isStored: false }));
      if (found === null) return computeOutcome();
      return found.then((stored) => (stored.has(name) ? { value: stored.get(name), isStored: true } : computeOutcome()));
    });
    const values = outcomes.map((outcome) => outcome.then((part) => part.value));
    values.forEach((value, index) => remember(parts, names[index] as string, value));
    if (store !== null) writeStore(store, address, outcomes, names);
    return values;
  };

  // Async, so a bad key rejects like any other failure; everything before the first `await` runs at once, which is
  // what puts a missing part in flight before a concurrent request looks for it.
  const getParts = async <Parts extends StatePartComputers>(state: string | StateAddress, computers: Parts): Promise<StatePartValues<Parts>> => {
    const address = toAddress(state);
    const parts = touchState(address);
    const names = Object.keys(computers);
    const pending = new Map<string, Promise<unknown>>();
    const missing: string[] = [];
    for (const name of names) {
      const cached = parts.get(name);
      if (cached === undefined) {
        missing.push(name);
        continue;
      }
      parts.delete(name);
      parts.set(name, cached);
      pending.set(name, cached);
    }
    if (missing.length > 0) {
      const started = startParts(address, parts, missing, computers);
      missing.forEach((name, index) => pending.set(name, started[index] as Promise<unknown>));
    }
    const values = await Promise.all(names.map((name) => pending.get(name) as Promise<unknown>));
    return Object.fromEntries(names.map((name, index) => [name, values[index]])) as StatePartValues<Parts>;
  };

  return {
    getParts,
    getPart: async <Value>(state: string | StateAddress, part: string, compute: () => Value): Promise<Awaited<Value>> => {
      const values = await getParts(state, { [part]: compute });
      return values[part] as Awaited<Value>;
    },
    clear: () => states.clear(),
  };
}

function assertLimit(name: string, value: number): void {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new RangeError(`createStateCache: ${name} must be a positive whole number, got ${String(value)}`);
  }
}

function toAddress(state: string | StateAddress): StateAddress {
  const address: StateAddress = typeof state === "string" ? { key: state } : state;
  if (typeof address.key !== "string" || address.key === "") {
    throw new TypeError("createStateCache: a state key must be a non-empty string");
  }
  return {
    key: address.key,
    ...(address.owner === undefined ? {} : { owner: address.owner }),
    ...(address.day === undefined ? {} : { day: address.day }),
  };
}

/** `compute()` as a promise; a synchronous throw becomes a rejection. */
function invoke(compute: () => unknown): Promise<unknown> {
  try {
    return Promise.resolve(compute());
  } catch (error) {
    return Promise.reject(error instanceof Error ? error : new Error(String(error)));
  }
}
