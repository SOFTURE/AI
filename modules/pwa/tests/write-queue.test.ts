// The offline write queue: an entry kept offline is sent once the network returns, exactly once even with two tabs
// over one storage, a refused entry waits for the user, and a broken storage never throws into the page.
import {
  createWriteQueue,
  getWriteQueueKey,
  type PendingWrite,
  type WriteQueueEvents,
  type WriteQueueLocks,
  type WriteQueueOptions,
  type WriteQueueStorage,
  type WriteQueueStorageEvent,
  type WriteSendOutcome,
} from "@softure-ai/pwa/react";
import { describe, expect, it, vi } from "vitest";

type Send = (entry: PendingWrite<Expense>) => Promise<WriteSendOutcome>;

interface Expense {
  readonly amount: number;
}

class FakeStorage implements WriteQueueStorage {
  readonly values = new Map<string, string>();
  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
  removeItem(key: string): void {
    this.values.delete(key);
  }
}

// One lock per name across every queue that shares it, granted in request order, like the Web Locks API.
class FakeLocks implements WriteQueueLocks {
  private readonly tails = new Map<string, Promise<unknown>>();
  async request(name: string, callback: (lock: unknown) => Promise<void>): Promise<unknown> {
    const previous = this.tails.get(name) ?? Promise.resolve();
    const granted = previous.then(() => callback({ name }));
    this.tails.set(
      name,
      granted.catch(() => undefined),
    );
    return granted;
  }
}

class FakeEvents implements WriteQueueEvents {
  readonly listeners = new Set<(event: WriteQueueStorageEvent) => void>();
  addEventListener(_type: "storage", listener: (event: WriteQueueStorageEvent) => void): void {
    this.listeners.add(listener);
  }
  removeEventListener(_type: "storage", listener: (event: WriteQueueStorageEvent) => void): void {
    this.listeners.delete(listener);
  }
  dispatch(key: string | null): void {
    for (const listener of [...this.listeners]) listener({ key });
  }
}

interface Device {
  readonly storage: FakeStorage;
  readonly locks: FakeLocks;
  online: boolean;
}

function makeDevice(): Device {
  return { storage: new FakeStorage(), locks: new FakeLocks(), online: true };
}

let nextId = 0;

function makeQueue(
  device: Device,
  send: (entry: PendingWrite<Expense>) => Promise<WriteSendOutcome>,
  overrides: Partial<WriteQueueOptions<Expense>> = {},
) {
  return createWriteQueue<Expense>({
    name: "expenses",
    send,
    getStorage: () => device.storage,
    getLocks: () => device.locks,
    getEvents: () => null,
    isOnline: () => device.online,
    createId: () => {
      nextId += 1;
      return `id-${nextId}`;
    },
    now: () => new Date("2026-12-12T10:00:00.000Z"),
    onError: () => undefined,
    ...overrides,
  });
}

const sent = (): Promise<WriteSendOutcome> => Promise.resolve({ status: "sent" });

describe("getWriteQueueKey", () => {
  it("prefixes the key with the area name", () => {
    expect(getWriteQueueKey("expenses")).toBe("expenses:pwa-write-queue");
  });

  it("rejects a name outside lowercase letters, digits and dashes", () => {
    expect(() => getWriteQueueKey("Expenses")).toThrow('got "Expenses"');
    expect(() => getWriteQueueKey("")).toThrow("lowercase letters");
  });
});

describe("createWriteQueue", () => {
  it("keeps an entry added offline on the device and sends nothing", async () => {
    const device = makeDevice();
    device.online = false;
    const send = vi.fn<Send>(sent);
    const queue = makeQueue(device, send);

    const result = queue.enqueue({ amount: 12 });
    await queue.flush();

    expect(result.status).toBe("queued");
    if (result.status !== "queued") return;
    expect(result.entry).toEqual({
      status: "pending",
      id: result.entry.id,
      payload: { amount: 12 },
      createdAt: "2026-12-12T10:00:00.000Z",
    });
    expect(send).not.toHaveBeenCalled();
    expect(JSON.parse(device.storage.getItem("expenses:pwa-write-queue") ?? "null")).toEqual([result.entry]);
    expect(queue.getSnapshot().pending).toEqual([result.entry]);
  });

  it("sends the entry once the network returns and removes it after the server answered", async () => {
    const device = makeDevice();
    device.online = false;
    const send = vi.fn<Send>(sent);
    const queue = makeQueue(device, send);
    const first = queue.enqueue({ amount: 1 });
    const second = queue.enqueue({ amount: 2 });

    device.online = true;
    await queue.flush();
    await queue.flush();

    expect(send.mock.calls.map(([entry]) => entry.payload)).toEqual([{ amount: 1 }, { amount: 2 }]);
    expect(send.mock.calls.map(([entry]) => entry.id)).toEqual([
      first.status === "queued" ? first.entry.id : null,
      second.status === "queued" ? second.entry.id : null,
    ]);
    expect(device.storage.getItem("expenses:pwa-write-queue")).toBeNull();
    expect(queue.getSnapshot()).toEqual({ pending: [], refused: [], isSending: false, storage: "device" });
  });

  it("sends every entry exactly once when two tabs flush together", async () => {
    const device = makeDevice();
    device.online = false;
    const received: string[] = [];
    const send = async (entry: PendingWrite<Expense>): Promise<WriteSendOutcome> => {
      await new Promise((resolve) => setTimeout(resolve, 1));
      received.push(entry.id);
      return { status: "sent" };
    };
    const firstTab = makeQueue(device, send);
    const secondTab = makeQueue(device, send);
    firstTab.enqueue({ amount: 1 });
    secondTab.enqueue({ amount: 2 });
    firstTab.enqueue({ amount: 3 });

    device.online = true;
    await Promise.all([firstTab.flush(), secondTab.flush(), firstTab.flush(), secondTab.flush()]);

    expect(received).toHaveLength(3);
    expect(new Set(received).size).toBe(3);
    expect(device.storage.getItem("expenses:pwa-write-queue")).toBeNull();
  });

  it("sends an entry added during a run in the same run", async () => {
    const device = makeDevice();
    const payloads: number[] = [];
    let queue: ReturnType<typeof makeQueue> | null = null;
    const send = (entry: PendingWrite<Expense>): Promise<WriteSendOutcome> => {
      payloads.push(entry.payload.amount);
      if (entry.payload.amount === 1) queue?.enqueue({ amount: 2 });
      return Promise.resolve({ status: "sent" });
    };
    queue = makeQueue(device, send);
    queue.enqueue({ amount: 1 });

    await queue.flush();

    expect(payloads).toEqual([1, 2]);
    expect(queue.getSnapshot().pending).toEqual([]);
  });

  it("shares one run between calls made while it is sending and reports isSending", async () => {
    const device = makeDevice();
    let release: () => void = () => undefined;
    const send = vi.fn(
      () =>
        new Promise<WriteSendOutcome>((resolve) => {
          release = () => resolve({ status: "sent" });
        }),
    );
    const queue = makeQueue(device, send);
    queue.enqueue({ amount: 1 });

    const first = queue.flush();
    const second = queue.flush();
    await Promise.resolve();
    await Promise.resolve();
    expect(queue.getSnapshot().isSending).toBe(true);
    release();
    await Promise.all([first, second]);

    expect(second).toBe(first);
    expect(send).toHaveBeenCalledTimes(1);
    expect(queue.getSnapshot().isSending).toBe(false);
  });

  it("keeps a refused entry aside and never sends it again on its own", async () => {
    const device = makeDevice();
    const send = vi.fn<Send>((): Promise<WriteSendOutcome> => Promise.resolve({ status: "refused", reason: "amount_invalid" }));
    const queue = makeQueue(device, send);
    const result = queue.enqueue({ amount: -1 });

    await queue.flush();
    await queue.flush();

    expect(send).toHaveBeenCalledTimes(1);
    const id = result.status === "queued" ? result.entry.id : "";
    expect(queue.getSnapshot().refused).toEqual([
      { status: "refused", id, payload: { amount: -1 }, createdAt: "2026-12-12T10:00:00.000Z", reason: "amount_invalid" },
    ]);
    expect(queue.getSnapshot().pending).toEqual([]);
  });

  it("sends a refused entry again on retry, with the same idempotency key", async () => {
    const device = makeDevice();
    const outcomes: WriteSendOutcome[] = [{ status: "refused", reason: "amount_invalid" }, { status: "sent" }];
    const send = vi.fn<Send>((): Promise<WriteSendOutcome> => Promise.resolve(outcomes.shift() ?? { status: "sent" }));
    const queue = makeQueue(device, send);
    const result = queue.enqueue({ amount: 5 });
    await queue.flush();

    const id = result.status === "queued" ? result.entry.id : "";
    await queue.retry(id);

    expect(send.mock.calls.map(([entry]) => entry.id)).toEqual([id, id]);
    expect(queue.getSnapshot()).toEqual({ pending: [], refused: [], isSending: false, storage: "device" });
  });

  it("removes an entry on drop", async () => {
    const device = makeDevice();
    const send = vi.fn<Send>((): Promise<WriteSendOutcome> => Promise.resolve({ status: "refused", reason: "duplicate" }));
    const queue = makeQueue(device, send);
    const result = queue.enqueue({ amount: 5 });
    await queue.flush();

    queue.drop(result.status === "queued" ? result.entry.id : "");

    expect(queue.getSnapshot().refused).toEqual([]);
    expect(device.storage.getItem("expenses:pwa-write-queue")).toBeNull();
  });

  it("keeps the entry and stops at a network failure or a thrown send", async () => {
    const device = makeDevice();
    const errors: unknown[] = [];
    const failure = new TypeError("Failed to fetch");
    const outcomes: (() => Promise<WriteSendOutcome>)[] = [
      () => Promise.resolve({ status: "network_error" }),
      () => Promise.reject(failure),
    ];
    const send = vi.fn<Send>((): Promise<WriteSendOutcome> => (outcomes.shift() ?? sent)());
    const queue = makeQueue(device, send, { onError: (error) => errors.push(error) });
    queue.enqueue({ amount: 1 });
    queue.enqueue({ amount: 2 });

    await queue.flush();
    expect(send).toHaveBeenCalledTimes(1);
    await queue.flush();
    expect(send).toHaveBeenCalledTimes(2);
    expect(errors).toEqual([failure]);
    expect(queue.getSnapshot().pending.map((entry) => entry.payload.amount)).toEqual([1, 2]);

    await queue.flush();
    expect(queue.getSnapshot().pending).toEqual([]);
  });

  it("stops sending when the network drops in the middle of a run", async () => {
    const device = makeDevice();
    const send = vi.fn<Send>((): Promise<WriteSendOutcome> => {
      device.online = false;
      return Promise.resolve({ status: "sent" });
    });
    const queue = makeQueue(device, send);
    queue.enqueue({ amount: 1 });
    queue.enqueue({ amount: 2 });

    await queue.flush();

    expect(send).toHaveBeenCalledTimes(1);
    expect(queue.getSnapshot().pending.map((entry) => entry.payload.amount)).toEqual([2]);
  });

  it("sends once per entry without the Web Locks API", async () => {
    const device = makeDevice();
    const send = vi.fn<Send>(sent);
    const queue = makeQueue(device, send, { getLocks: () => null });
    queue.enqueue({ amount: 1 });

    await Promise.all([queue.flush(), queue.flush()]);

    expect(send).toHaveBeenCalledTimes(1);
  });

  it("moves to memory without throwing when the storage itself is blocked", async () => {
    const errors: unknown[] = [];
    const blocked = new DOMException("The operation is insecure.", "SecurityError");
    const send = vi.fn<Send>(sent);
    const queue = makeQueue(makeDevice(), send, {
      getStorage: () => {
        throw blocked;
      },
      onError: (error) => errors.push(error),
    });

    const result = queue.enqueue({ amount: 3 });

    expect(result.status).toBe("queued");
    expect(queue.getSnapshot().storage).toBe("memory");
    expect(queue.getSnapshot().pending.map((entry) => entry.payload)).toEqual([{ amount: 3 }]);
    expect(errors).toEqual([blocked]);
    await queue.flush();
    expect(send).toHaveBeenCalledTimes(1);
    expect(queue.getSnapshot().pending).toEqual([]);
  });

  it("keeps its entries in memory when a write is refused (a full quota)", () => {
    const device = makeDevice();
    const queue = makeQueue(device, sent);
    queue.enqueue({ amount: 1 });
    device.storage.setItem = () => {
      throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
    };

    const result = queue.enqueue({ amount: 2 });

    expect(result.status).toBe("queued");
    expect(queue.getSnapshot().storage).toBe("memory");
    expect(queue.getSnapshot().pending.map((entry) => entry.payload.amount)).toEqual([1, 2]);
  });

  it("keeps the entries it had when a read fails", () => {
    const device = makeDevice();
    const queue = makeQueue(device, sent);
    queue.enqueue({ amount: 1 });
    device.storage.getItem = () => {
      throw new Error("storage gone");
    };

    queue.enqueue({ amount: 2 });

    expect(queue.getSnapshot().storage).toBe("memory");
    expect(queue.getSnapshot().pending.map((entry) => entry.payload.amount)).toEqual([1, 2]);
  });

  it("reads unreadable stored text as an empty queue and skips malformed entries", () => {
    const device = makeDevice();
    device.storage.setItem("expenses:pwa-write-queue", "{not json");
    expect(makeQueue(device, sent).getSnapshot().pending).toEqual([]);

    const good = { status: "pending", id: "a", payload: { amount: 1 }, createdAt: "2026-12-12T09:00:00.000Z" };
    device.storage.setItem(
      "expenses:pwa-write-queue",
      JSON.stringify([good, { status: "pending", id: 7 }, { status: "refused", id: "b", payload: 1, createdAt: "x" }, null]),
    );
    expect(makeQueue(device, sent).getSnapshot().pending).toEqual([good]);

    device.storage.setItem("expenses:pwa-write-queue", JSON.stringify({ entries: [] }));
    expect(makeQueue(device, sent).getSnapshot()).toEqual({ pending: [], refused: [], isSending: false, storage: "device" });
  });

  it("answers full once maxEntries entries are kept", () => {
    const queue = makeQueue(makeDevice(), sent, { maxEntries: 2 });
    queue.enqueue({ amount: 1 });
    queue.enqueue({ amount: 2 });

    expect(queue.enqueue({ amount: 3 })).toEqual({ status: "full" });
    expect(queue.getSnapshot().pending).toHaveLength(2);
  });

  it("follows another tab's writes of its key, and only while subscribed", () => {
    const device = makeDevice();
    const events = new FakeEvents();
    const thisTab = makeQueue(device, sent, { getEvents: () => events });
    const otherTab = makeQueue(device, sent);
    expect(thisTab.getSnapshot().pending).toEqual([]);
    const listener = vi.fn();
    const unsubscribe = thisTab.subscribe(listener);

    otherTab.enqueue({ amount: 9 });
    events.dispatch("another:key");
    expect(listener).not.toHaveBeenCalled();
    events.dispatch("expenses:pwa-write-queue");
    expect(listener).toHaveBeenCalledTimes(1);
    expect(thisTab.getSnapshot().pending.map((entry) => entry.payload)).toEqual([{ amount: 9 }]);

    unsubscribe();
    expect(events.listeners.size).toBe(0);
  });
});
