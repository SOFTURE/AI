import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createStateCache,
  getStateCacheStore,
  setStateCacheStore,
  type StateAddress,
  type StateCacheStore,
} from "@softure-ai/core";

interface Deferred<Value> {
  readonly promise: Promise<Value>;
  readonly resolve: (value: Value) => void;
  readonly reject: (error: unknown) => void;
}

function defer<Value>(): Deferred<Value> {
  let resolve: (value: Value) => void = () => undefined;
  let reject: (error: unknown) => void = () => undefined;
  const promise = new Promise<Value>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

/** A store backed by a map, recording every call. */
function createMemoryStore(initial: Record<string, Record<string, unknown>> = {}) {
  const rows = new Map<string, Map<string, unknown>>(Object.entries(initial).map(([key, parts]) => [key, new Map(Object.entries(parts))]));
  const reads: { state: StateAddress; parts: readonly string[] }[] = [];
  const writes: { state: StateAddress; entries: Record<string, unknown> }[] = [];
  const store: StateCacheStore = {
    read: (state, parts) => {
      reads.push({ state, parts: [...parts] });
      const row = rows.get(state.key) ?? new Map<string, unknown>();
      return Promise.resolve(new Map(parts.filter((part) => row.has(part)).map((part) => [part, row.get(part)])));
    },
    write: (state, entries) => {
      writes.push({ state, entries: Object.fromEntries(entries) });
      const row = rows.get(state.key) ?? new Map<string, unknown>();
      for (const [part, value] of entries) row.set(part, value);
      rows.set(state.key, row);
      return Promise.resolve();
    },
  };
  return { store, reads, writes };
}

async function settle(): Promise<void> {
  for (let round = 0; round < 10; round += 1) await Promise.resolve();
}

afterEach(() => {
  setStateCacheStore(null);
});

describe("createStateCache", () => {
  it("computes a part once and answers later requests from memory", async () => {
    const cache = createStateCache({ maxStates: 10, maxResultsPerState: 10 });
    const compute = vi.fn(() => 42);
    expect(await cache.getPart("s-1", "total", compute)).toBe(42);
    expect(await cache.getPart("s-1", "total", compute)).toBe(42);
    expect(compute).toHaveBeenCalledTimes(1);
  });

  it("computes only the parts a state lacks", async () => {
    const cache = createStateCache({ maxStates: 10, maxResultsPerState: 10 });
    const a = vi.fn(() => "A");
    const b = vi.fn(() => Promise.resolve("B"));
    expect(await cache.getParts("s-1", { a })).toEqual({ a: "A" });
    expect(await cache.getParts("s-1", { a, b })).toEqual({ a: "A", b: "B" });
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
  });

  it("shares a part in flight between concurrent requests", async () => {
    const cache = createStateCache({ maxStates: 10, maxResultsPerState: 10 });
    const deferred = defer<number>();
    const compute = vi.fn(() => deferred.promise);
    const first = cache.getPart("s-1", "slow", compute);
    const second = cache.getParts("s-1", { slow: compute });
    deferred.resolve(7);
    expect(await first).toBe(7);
    expect(await second).toEqual({ slow: 7 });
    expect(compute).toHaveBeenCalledTimes(1);
  });

  it("drops a rejected part, so the next request computes it again", async () => {
    const cache = createStateCache({ maxStates: 10, maxResultsPerState: 10 });
    const compute = vi.fn().mockRejectedValueOnce(new Error("boom")).mockResolvedValueOnce("ok");
    await expect(cache.getPart("s-1", "p", compute)).rejects.toThrow("boom");
    expect(await cache.getPart("s-1", "p", compute)).toBe("ok");
    expect(compute).toHaveBeenCalledTimes(2);
  });

  it("turns a synchronous throw into a rejection that is dropped too", async () => {
    const cache = createStateCache({ maxStates: 10, maxResultsPerState: 10 });
    const compute = vi.fn((): string => {
      throw new Error("sync");
    });
    await expect(cache.getPart("s-1", "p", compute)).rejects.toThrow("sync");
    await expect(cache.getPart("s-1", "p", compute)).rejects.toThrow("sync");
    expect(compute).toHaveBeenCalledTimes(2);
  });

  it("keeps a cached undefined or null as a hit", async () => {
    const cache = createStateCache({ maxStates: 10, maxResultsPerState: 10 });
    const compute = vi.fn(() => undefined);
    await cache.getPart("s-1", "p", compute);
    await cache.getPart("s-1", "p", compute);
    expect(compute).toHaveBeenCalledTimes(1);
  });

  it("evicts the least recently used state beyond maxStates", async () => {
    const cache = createStateCache({ maxStates: 2, maxResultsPerState: 10 });
    const compute = vi.fn((value: string) => value);
    await cache.getPart("s-1", "p", () => compute("1"));
    await cache.getPart("s-2", "p", () => compute("2"));
    await cache.getPart("s-1", "p", () => compute("1"));
    await cache.getPart("s-3", "p", () => compute("3"));
    expect(compute).toHaveBeenCalledTimes(3);
    await cache.getPart("s-1", "p", () => compute("1"));
    expect(compute).toHaveBeenCalledTimes(3);
    await cache.getPart("s-2", "p", () => compute("2"));
    expect(compute).toHaveBeenCalledTimes(4);
  });

  it("caps the results per state, least recently used first", async () => {
    const cache = createStateCache({ maxStates: 10, maxResultsPerState: 2 });
    const compute = vi.fn((part: string) => part);
    await cache.getPart("s-1", "a", () => compute("a"));
    await cache.getPart("s-1", "b", () => compute("b"));
    await cache.getPart("s-1", "a", () => compute("a"));
    await cache.getPart("s-1", "c", () => compute("c"));
    expect(compute).toHaveBeenCalledTimes(3);
    await cache.getPart("s-1", "a", () => compute("a"));
    expect(compute).toHaveBeenCalledTimes(3);
    await cache.getPart("s-1", "b", () => compute("b"));
    expect(compute).toHaveBeenCalledTimes(4);
  });

  it("keeps two owners apart even under the same key", async () => {
    const cache = createStateCache({ maxStates: 10, maxResultsPerState: 10 });
    expect(await cache.getPart({ key: "k", owner: "o-1" }, "p", () => "one")).toBe("one");
    expect(await cache.getPart({ key: "k", owner: "o-2" }, "p", () => "two")).toBe("two");
    expect(await cache.getPart({ key: "k", owner: "o-1" }, "p", () => "again")).toBe("one");
    expect(await cache.getPart("k", "p", () => "none")).toBe("none");
  });

  it("empties on clear()", async () => {
    const cache = createStateCache({ maxStates: 10, maxResultsPerState: 10 });
    const compute = vi.fn(() => 1);
    await cache.getPart("s-1", "p", compute);
    cache.clear();
    await cache.getPart("s-1", "p", compute);
    expect(compute).toHaveBeenCalledTimes(2);
  });

  it("costs a sequence of readers what its parts cost once", async () => {
    const cache = createStateCache({ maxStates: 10, maxResultsPerState: 10 });
    const work: string[] = [];
    const parts = {
      ledger: () => {
        work.push("ledger");
        return 1;
      },
      forecast: () => {
        work.push("forecast");
        return 2;
      },
      taxes: () => {
        work.push("taxes");
        return 3;
      },
    };
    const state = "state-of-one-account";
    await cache.getParts(state, { ledger: parts.ledger, forecast: parts.forecast });
    await cache.getParts(state, { forecast: parts.forecast, taxes: parts.taxes });
    await cache.getParts(state, { ledger: parts.ledger, taxes: parts.taxes });
    await Promise.all([cache.getParts(state, parts), cache.getParts(state, parts)]);
    expect(work.sort()).toEqual(["forecast", "ledger", "taxes"]);
  });

  it("throws a RangeError for limits that are not positive whole numbers", () => {
    expect(() => createStateCache({ maxStates: 0, maxResultsPerState: 1 })).toThrow(
      new RangeError("createStateCache: maxStates must be a positive whole number, got 0"),
    );
    expect(() => createStateCache({ maxStates: 1, maxResultsPerState: 1.5 })).toThrow(
      new RangeError("createStateCache: maxResultsPerState must be a positive whole number, got 1.5"),
    );
  });

  it("refuses an empty key", async () => {
    const cache = createStateCache({ maxStates: 1, maxResultsPerState: 1 });
    await expect(cache.getPart("", "p", () => 1)).rejects.toThrow(new TypeError("createStateCache: a state key must be a non-empty string"));
  });
});

describe("createStateCache with a second-level store", () => {
  it("takes parts from the store without computing them, a stored null included", async () => {
    const { store } = createMemoryStore({ "s-1": { a: "stored", b: null } });
    const cache = createStateCache({ maxStates: 10, maxResultsPerState: 10, store });
    const a = vi.fn(() => "computed");
    const b = vi.fn(() => "computed");
    expect(await cache.getParts("s-1", { a, b })).toEqual({ a: "stored", b: null });
    expect(a).not.toHaveBeenCalled();
    expect(b).not.toHaveBeenCalled();
  });

  it("calls the store once each way per request, only for the missing parts", async () => {
    const { store, reads, writes } = createMemoryStore({ "s-1": { a: 1 } });
    const cache = createStateCache({ maxStates: 10, maxResultsPerState: 10, store });
    await cache.getPart("s-1", "c", () => 3);
    await settle();
    reads.length = 0;
    writes.length = 0;
    expect(await cache.getParts("s-1", { a: () => 0, b: () => 2, c: () => 0 })).toEqual({ a: 1, b: 2, c: 3 });
    await settle();
    expect(reads).toEqual([{ state: { key: "s-1" }, parts: ["a", "b"] }]);
    expect(writes).toEqual([{ state: { key: "s-1" }, entries: { b: 2 } }]);
  });

  it("writes nothing when every missing part came from the store", async () => {
    const { store, writes } = createMemoryStore({ "s-1": { a: 1 } });
    const cache = createStateCache({ maxStates: 10, maxResultsPerState: 10, store });
    await cache.getPart("s-1", "a", () => 0);
    await settle();
    expect(writes).toEqual([]);
  });

  it("passes the whole address to the store", async () => {
    const { store, reads, writes } = createMemoryStore();
    const cache = createStateCache({ maxStates: 10, maxResultsPerState: 10, store });
    await cache.getPart({ key: "k", owner: "o-1", day: "2026-12-25" }, "p", () => 1);
    await settle();
    expect(reads[0]?.state).toEqual({ key: "k", owner: "o-1", day: "2026-12-25" });
    expect(writes[0]?.state).toEqual({ key: "k", owner: "o-1", day: "2026-12-25" });
  });

  it("leaves a rejected part out of the write", async () => {
    const { store, writes } = createMemoryStore();
    const cache = createStateCache({ maxStates: 10, maxResultsPerState: 10, store });
    await expect(cache.getParts("s-1", { good: () => 1, bad: () => Promise.reject(new Error("bad")) })).rejects.toThrow("bad");
    await settle();
    expect(writes).toEqual([{ state: { key: "s-1" }, entries: { good: 1 } }]);
  });

  it("computes every part when the store read fails, and reports the failure", async () => {
    const failure = new Error("store down");
    const onStoreError = vi.fn();
    const store: StateCacheStore = { read: () => Promise.reject(failure), write: () => Promise.resolve() };
    const cache = createStateCache({ maxStates: 10, maxResultsPerState: 10, store, onStoreError });
    expect(await cache.getPart({ key: "s-1", owner: "o" }, "p", () => "computed")).toBe("computed");
    expect(onStoreError).toHaveBeenCalledWith(failure, { operation: "read", state: { key: "s-1", owner: "o" } });
  });

  it("keeps the computed parts when the store write fails, and reports the failure", async () => {
    const failure = new Error("disk full");
    const onStoreError = vi.fn();
    const store: StateCacheStore = { read: () => Promise.resolve(new Map()), write: () => Promise.reject(failure) };
    const cache = createStateCache({ maxStates: 10, maxResultsPerState: 10, store, onStoreError });
    const compute = vi.fn(() => "v");
    expect(await cache.getPart("s-1", "p", compute)).toBe("v");
    await settle();
    expect(onStoreError).toHaveBeenCalledWith(failure, { operation: "write", state: { key: "s-1" } });
    expect(await cache.getPart("s-1", "p", compute)).toBe("v");
    expect(compute).toHaveBeenCalledTimes(1);
  });

  it("logs a store failure when no onStoreError is given", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const failure = new Error("store down");
    const store: StateCacheStore = { read: () => Promise.reject(failure), write: () => Promise.resolve() };
    const cache = createStateCache({ maxStates: 10, maxResultsPerState: 10, store });
    await cache.getPart("s-1", "p", () => 1);
    expect(log).toHaveBeenCalledWith('createStateCache: the store read failed for state "s-1"', failure);
    log.mockRestore();
  });

  it("uses the store installed on globalThis, read at request time", async () => {
    const cache = createStateCache({ maxStates: 10, maxResultsPerState: 10 });
    const { store, reads } = createMemoryStore({ "s-1": { p: "global" } });
    expect(getStateCacheStore()).toBeNull();
    setStateCacheStore(store);
    expect(getStateCacheStore()).toBe(store);
    expect(await cache.getPart("s-1", "p", () => "computed")).toBe("global");
    expect(reads).toHaveLength(1);
    const slot = (globalThis as unknown as Record<symbol, unknown>)[Symbol.for("@softure-ai/core/state-cache-store")];
    expect(slot).toBe(store);
  });

  it("ignores the installed store when the options say store: null", async () => {
    const { store, reads } = createMemoryStore({ "s-1": { p: "global" } });
    setStateCacheStore(store);
    const cache = createStateCache({ maxStates: 10, maxResultsPerState: 10, store: null });
    expect(await cache.getPart("s-1", "p", () => "computed")).toBe("computed");
    expect(reads).toHaveLength(0);
  });

  it("shares a part in flight while the store read is pending", async () => {
    const pending = defer<ReadonlyMap<string, unknown>>();
    const read = vi.fn(() => pending.promise);
    const store: StateCacheStore = { read, write: () => Promise.resolve() };
    const cache = createStateCache({ maxStates: 10, maxResultsPerState: 10, store });
    const compute = vi.fn(() => "v");
    const first = cache.getPart("s-1", "p", compute);
    const second = cache.getPart("s-1", "p", compute);
    pending.resolve(new Map());
    expect(await Promise.all([first, second])).toEqual(["v", "v"]);
    expect(read).toHaveBeenCalledTimes(1);
    expect(compute).toHaveBeenCalledTimes(1);
  });
});

describe("createStateCache with more parts than a state keeps", () => {
  it("still answers every part a request asked for", async () => {
    const cache = createStateCache({ maxStates: 1, maxResultsPerState: 1 });
    expect(await cache.getParts("s-1", { a: () => 1, b: () => 2, c: () => 3 })).toEqual({ a: 1, b: 2, c: 3 });
  });
});
