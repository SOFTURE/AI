// Writes made offline: the page keeps them on the device and sends them once the network returns, one at a time, so
// an entry reaches the server once even with two tabs open. Each entry carries a client-made idempotency key: the
// server keeps an entry once even when an answer was lost and the entry is sent again.

/** The storage the queue lives in; `localStorage` by default. */
export type WriteQueueStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** The part of the Web Locks API the queue uses (`navigator.locks`): one sender across the tabs of the origin. */
export interface WriteQueueLocks {
  request(name: string, callback: (lock: unknown) => Promise<void>): Promise<unknown>;
}

/** A `storage` event: another tab wrote the key (`null` when it cleared the whole storage). */
export interface WriteQueueStorageEvent {
  readonly key: string | null;
}

/** Where the `storage` events of other tabs arrive; `window` by default. */
export interface WriteQueueEvents {
  addEventListener(type: "storage", listener: (event: WriteQueueStorageEvent) => void): void;
  removeEventListener(type: "storage", listener: (event: WriteQueueStorageEvent) => void): void;
}

/** An entry waiting to be sent. `id` is its idempotency key. */
export interface PendingWrite<P> {
  readonly status: "pending";
  readonly id: string;
  readonly payload: P;
  readonly createdAt: string;
}

/** An entry the server refused (validation, not the network): kept aside until `retry` or `drop`. */
export interface RefusedWrite<P> {
  readonly status: "refused";
  readonly id: string;
  readonly payload: P;
  readonly createdAt: string;
  readonly reason: string;
}

export type QueuedWrite<P> = PendingWrite<P> | RefusedWrite<P>;

/**
 * What the app's `send` answers. `sent`: the server kept it (or already had it under the same id), the entry goes.
 * `refused`: the server will not keep it as it is, the entry waits for the user. `network_error`: try again later.
 * A thrown or rejected `send` (a server action called without a network) counts as `network_error`.
 */
export type WriteSendOutcome = { readonly status: "sent" } | { readonly status: "refused"; readonly reason: string } | { readonly status: "network_error" };

export type EnqueueResult<P> = { readonly status: "queued"; readonly entry: PendingWrite<P> } | { readonly status: "full" };

/** `device`: the queue is kept in `localStorage`; `memory`: the storage failed and the queue lives as long as the page. */
export type WriteQueueStorageKind = "device" | "memory";

export interface WriteQueueSnapshot<P> {
  readonly pending: readonly PendingWrite<P>[];
  readonly refused: readonly RefusedWrite<P>[];
  readonly isSending: boolean;
  readonly storage: WriteQueueStorageKind;
}

/** The browser parts the queue uses, each injectable for tests. */
export interface WriteQueueEnvironment {
  /** Throws where storage is blocked; the queue then lives in memory. */
  readonly getStorage: () => WriteQueueStorage;
  /** `null` without the Web Locks API: the queue still sends one entry at a time within the tab. */
  readonly getLocks: () => WriteQueueLocks | null;
  /** `null` outside a browser. */
  readonly getEvents: () => WriteQueueEvents | null;
  readonly isOnline: () => boolean;
  readonly createId: () => string;
  readonly now: () => Date;
  /** A storage failure or a thrown `send`; `console.error` by default. Never thrown into the page. */
  readonly onError: (error: unknown) => void;
}

export interface WriteQueueOptions<P> extends Partial<WriteQueueEnvironment> {
  /** The app area, lowercase letters, digits and dashes: the key is `<name>:pwa-write-queue`. */
  readonly name: string;
  /** Sends one entry to the server (a server action that keeps `entry.id` as its idempotency key). */
  readonly send: (entry: PendingWrite<P>) => Promise<WriteSendOutcome>;
  /** Entries kept at most (pending and refused); `enqueue` answers `full` beyond it. 100 by default. */
  readonly maxEntries?: number;
}

export interface WriteQueue<P> {
  readonly key: string;
  /** Keeps `payload` (a JSON value) as a pending entry; it is not sent until `flush`. */
  readonly enqueue: (payload: P) => EnqueueResult<P>;
  /**
   * Sends the pending entries while online, one at a time, under one lock across tabs. A call while a run is going
   * shares it (plus one more pass for what arrived meanwhile). Never rejects.
   */
  readonly flush: () => Promise<void>;
  /** Turns a refused entry pending again and sends it. */
  readonly retry: (id: string) => Promise<void>;
  /** Removes an entry, pending or refused. */
  readonly drop: (id: string) => void;
  readonly subscribe: (listener: () => void) => () => void;
  readonly getSnapshot: () => WriteQueueSnapshot<P>;
}

export const WRITE_QUEUE_MAX_ENTRIES = 100;

// The same rule as the install offer's app id: lowercase letters, digits and dashes.
const NAME_PATTERN = /^[a-z0-9][a-z0-9-]*$/;

/** The `localStorage` key of a queue: `<name>:pwa-write-queue`. Register it for sign-out with `registerDeviceData`. */
export function getWriteQueueKey(name: string): string {
  if (!NAME_PATTERN.test(name)) {
    throw new Error(`getWriteQueueKey: name must be lowercase letters, digits and dashes, got ${JSON.stringify(name)}`);
  }
  return `${name}:pwa-write-queue`;
}

/** The snapshot a server render shows: nothing queued. */
export const EMPTY_WRITE_QUEUE_SNAPSHOT: WriteQueueSnapshot<never> = Object.freeze({
  pending: Object.freeze([]),
  refused: Object.freeze([]),
  isSending: false,
  storage: "device",
});

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isQueuedWrite(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if (typeof value.id !== "string" || typeof value.createdAt !== "string" || !("payload" in value)) return false;
  return value.status === "pending" || (value.status === "refused" && typeof value.reason === "string");
}

// Stored text the queue cannot read (another version, a hand edit) is skipped entry by entry, never thrown.
function parseEntries<P>(raw: string | null): readonly QueuedWrite<P>[] {
  if (raw === null) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  // The payload is the app's own JSON, written by this queue; its shape is the app's type.
  return parsed.filter(isQueuedWrite) as QueuedWrite<P>[];
}

function isPending<P>(entry: QueuedWrite<P>): entry is PendingWrite<P> {
  return entry.status === "pending";
}

function isRefused<P>(entry: QueuedWrite<P>): entry is RefusedWrite<P> {
  return entry.status === "refused";
}

function getBrowserStorage(): WriteQueueStorage {
  return window.localStorage;
}

function getBrowserLocks(): WriteQueueLocks | null {
  return typeof navigator !== "undefined" && "locks" in navigator ? navigator.locks : null;
}

function getBrowserEvents(): WriteQueueEvents | null {
  return typeof window === "undefined" ? null : window;
}

function isBrowserOnline(): boolean {
  return typeof navigator === "undefined" || navigator.onLine;
}

function reportError(error: unknown): void {
  console.error("pwa write queue:", error);
}

/** A queue of writes for one app area, kept on the device until the server answered. */
export function createWriteQueue<P>(options: WriteQueueOptions<P>): WriteQueue<P> {
  const key = getWriteQueueKey(options.name);
  const getStorage = options.getStorage ?? getBrowserStorage;
  const getLocks = options.getLocks ?? getBrowserLocks;
  const getEvents = options.getEvents ?? getBrowserEvents;
  const isOnline = options.isOnline ?? isBrowserOnline;
  const createId = options.createId ?? (() => crypto.randomUUID());
  const now = options.now ?? (() => new Date());
  const onError = options.onError ?? reportError;
  const maxEntries = options.maxEntries ?? WRITE_QUEUE_MAX_ENTRIES;

  const listeners = new Set<() => void>();
  let entries: readonly QueuedWrite<P>[] = [];
  let isInMemory = false;
  let isLoaded = false;
  let isSending = false;
  let snapshot: WriteQueueSnapshot<P> = EMPTY_WRITE_QUEUE_SNAPSHOT;
  let run: Promise<void> | null = null;
  let isPassRequested = false;
  let events: WriteQueueEvents | null = null;

  function moveToMemory(error: unknown): void {
    isInMemory = true;
    onError(error);
  }

  // Reads the stored queue, so a write of another tab is seen before every change.
  function load(): readonly QueuedWrite<P>[] {
    isLoaded = true;
    if (isInMemory) return entries;
    try {
      entries = parseEntries<P>(getStorage().getItem(key));
    } catch (error) {
      moveToMemory(error);
    }
    return entries;
  }

  function takeSnapshot(): void {
    snapshot = {
      pending: entries.filter(isPending),
      refused: entries.filter(isRefused),
      isSending,
      storage: isInMemory ? "memory" : "device",
    };
  }

  function publish(): void {
    takeSnapshot();
    for (const listener of [...listeners]) listener();
  }

  // Read and write with no await between them: no other tab's write lands in between.
  function update(change: (current: readonly QueuedWrite<P>[]) => readonly QueuedWrite<P>[]): void {
    entries = change(load());
    if (!isInMemory) {
      try {
        if (entries.length === 0) getStorage().removeItem(key);
        else getStorage().setItem(key, JSON.stringify(entries));
      } catch (error) {
        moveToMemory(error);
      }
    }
    publish();
  }

  function setSending(value: boolean): void {
    if (isSending === value) return;
    isSending = value;
    publish();
  }

  async function sendOne(entry: PendingWrite<P>): Promise<WriteSendOutcome> {
    try {
      return await options.send(entry);
    } catch (error) {
      onError(error);
      return { status: "network_error" };
    }
  }

  async function sendPending(): Promise<void> {
    while (isOnline()) {
      const next = load().find(isPending);
      if (next === undefined) return;
      const outcome = await sendOne(next);
      if (outcome.status === "network_error") return;
      if (outcome.status === "sent") {
        update((current) => current.filter((entry) => entry.id !== next.id));
      } else {
        const refused: RefusedWrite<P> = { ...next, status: "refused", reason: outcome.reason };
        update((current) => current.map((entry) => (entry.id === next.id && entry.status === "pending" ? refused : entry)));
      }
    }
  }

  // A waiting lock, not `ifAvailable`: the next tab re-reads the queue after the holder and finds what is left.
  async function sendUnderLock(): Promise<void> {
    const locks = getLocks();
    if (locks === null) {
      await sendPending();
      return;
    }
    await locks.request(key, () => sendPending());
  }

  async function runPasses(): Promise<void> {
    setSending(true);
    try {
      do {
        isPassRequested = false;
        await sendUnderLock();
      } while (isPassRequested && isOnline());
    } catch (error) {
      onError(error);
    } finally {
      run = null;
      setSending(false);
    }
  }

  function flush(): Promise<void> {
    if (run !== null) {
      isPassRequested = true;
      return run;
    }
    if (!isOnline()) return Promise.resolve();
    run = runPasses();
    return run;
  }

  function onStorage(event: WriteQueueStorageEvent): void {
    if (isInMemory || (event.key !== null && event.key !== key)) return;
    load();
    publish();
  }

  return {
    key,
    enqueue(payload) {
      if (load().length >= maxEntries) return { status: "full" };
      const entry: PendingWrite<P> = { status: "pending", id: createId(), payload, createdAt: now().toISOString() };
      update((current) => [...current, entry]);
      return { status: "queued", entry };
    },
    flush,
    retry(id) {
      update((current) =>
        current.map((entry): QueuedWrite<P> =>
          entry.id === id && entry.status === "refused"
            ? { status: "pending", id: entry.id, payload: entry.payload, createdAt: entry.createdAt }
            : entry,
        ),
      );
      return flush();
    },
    drop(id) {
      update((current) => current.filter((entry) => entry.id !== id));
    },
    subscribe(listener) {
      listeners.add(listener);
      if (listeners.size === 1) {
        events = getEvents();
        events?.addEventListener("storage", onStorage);
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          events?.removeEventListener("storage", onStorage);
          events = null;
        }
      };
    },
    getSnapshot() {
      if (!isLoaded) {
        load();
        takeSnapshot();
      }
      return snapshot;
    },
  };
}
