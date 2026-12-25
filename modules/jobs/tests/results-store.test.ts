// The derived result store: core's second-level store seam on `jobs.derived_results`.
import { createStateCache, type StateCacheStore } from "@softure-ai/core";
import type { Queryable } from "@softure-ai/db";
import { createDerivedResultStore, decodeDerivedResult, encodeDerivedResult, type DerivedResultMiss, type DerivedResultStore } from "@softure-ai/jobs/results";
import { sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestJobs, NOW, type TestJobs } from "./support.js";

interface LogLine {
  readonly level: "info" | "warn" | "error";
  readonly message: string;
  readonly fields?: Readonly<Record<string, unknown>>;
}

function createLog(): { lines: LogLine[]; logger: { info: (m: string, f?: object) => void; warn: (m: string, f?: object) => void; error: (m: string, f?: object) => void } } {
  const lines: LogLine[] = [];
  const push = (level: LogLine["level"]) => (message: string, fields?: object) => {
    lines.push({ level, message, fields: fields as LogLine["fields"] });
  };
  return { lines, logger: { info: push("info"), warn: push("warn"), error: push("error") } };
}

/** The database with a count of the statements it was asked to build. */
function countStatements(db: Queryable): { db: Queryable; counts: { select: number; insert: number } } {
  const counts = { select: 0, insert: 0 };
  const counted = new Proxy(db, {
    get(target, name, receiver) {
      const value: unknown = Reflect.get(target, name, receiver);
      if ((name === "select" || name === "insert") && typeof value === "function") {
        return (...args: unknown[]) => {
          counts[name] += 1;
          return (value as (...a: unknown[]) => unknown).apply(target, args);
        };
      }
      return value;
    },
  });
  return { db: counted, counts };
}

const STATE = { key: "state-1", owner: "owner-a", day: "2026-09-15" };

describe("the derived result store", () => {
  let t: TestJobs;
  let log: ReturnType<typeof createLog>;
  let store: DerivedResultStore;

  beforeEach(async () => {
    t = await createTestJobs();
    log = createLog();
    store = createDerivedResultStore({ db: t.database.db, build: "build-1", logger: log.logger, clock: t.clock }) as DerivedResultStore;
  });

  afterEach(async () => {
    await store.flush();
    await t.database.close();
  });

  it("is no store without a build, so the cache runs on memory alone", () => {
    expect(createDerivedResultStore({ db: t.database.db, build: null })).toBeNull();
  });

  it("refuses an empty or too long build", () => {
    expect(() => createDerivedResultStore({ db: t.database.db, build: "" })).toThrow(RangeError);
    expect(() => createDerivedResultStore({ db: t.database.db, build: "b".repeat(251) })).toThrow(RangeError);
  });

  it("fits core's store seam", () => {
    const seam: StateCacheStore = store;
    expect(typeof seam.read).toBe("function");
  });

  it("returns written values as they went in, a stored null included", async () => {
    const value = { map: new Map([["a", 1]]), set: new Set([1, 2]), date: new Date("2026-01-02T03:04:05Z"), nan: Number.NaN, minusZero: -0, missing: undefined, big: 10n, nested: [{ deep: "x" }] };
    await store.write(STATE, new Map<string, unknown>([["overview", value], ["empty", null]]));
    await store.flush();

    const found = await store.read(STATE, ["overview", "empty", "absent"]);

    expect([...found.keys()].sort()).toEqual(["empty", "overview"]);
    expect(found.get("empty")).toBeNull();
    const overview = found.get("overview") as typeof value;
    expect(overview.map).toEqual(new Map([["a", 1]]));
    expect(overview.set).toEqual(new Set([1, 2]));
    expect(overview.date).toEqual(new Date("2026-01-02T03:04:05Z"));
    expect(overview.nan).toBeNaN();
    expect(Object.is(overview.minusZero, -0)).toBe(true);
    expect("missing" in overview).toBe(true);
    expect(overview.big).toBe(10n);
    expect(overview.nested).toEqual([{ deep: "x" }]);
  });

  it("files a row under owner, build, state, part and day", async () => {
    await store.write(STATE, new Map([["overview", 1]]));
    await store.flush();
    const rows = await t.database.db.execute(sql`SELECT owner_id, build, state, part, day::text AS day, written_at FROM jobs.derived_results`);
    expect(rows.rows).toEqual([
      { owner_id: "owner-a", build: `build-1:v8-${process.versions.v8}`, state: "state-1", part: "overview", day: "2026-09-15", written_at: expect.anything() as unknown },
    ]);
    expect(new Date(String((rows.rows[0] as { written_at: unknown }).written_at))).toEqual(NOW);
  });

  it("never answers for another owner, another build or another state", async () => {
    await store.write(STATE, new Map([["overview", "secret"]]));
    await store.flush();
    const otherBuild = createDerivedResultStore({ db: t.database.db, build: "build-2", logger: log.logger }) as DerivedResultStore;

    expect((await store.read({ ...STATE, owner: "owner-b" }, ["overview"])).size).toBe(0);
    expect((await store.read({ key: STATE.key }, ["overview"])).size).toBe(0);
    expect((await store.read({ ...STATE, key: "state-2" }, ["overview"])).size).toBe(0);
    expect((await otherBuild.read(STATE, ["overview"])).size).toBe(0);
    expect((await store.read({ ...STATE, day: "2026-09-16" }, ["overview"])).get("overview")).toBe("secret");
  });

  it("treats an undecodable value as a miss and overwrites it with the next write", async () => {
    await store.write(STATE, new Map([["overview", 1]]));
    await store.flush();
    await t.database.db.execute(sql`UPDATE jobs.derived_results SET value = '\\x0102'::bytea`);

    expect((await store.read(STATE, ["overview"])).size).toBe(0);

    await store.write(STATE, new Map([["overview", 2]]));
    await store.flush();
    expect((await store.read(STATE, ["overview"])).get("overview")).toBe(2);
  });

  it("reads and writes in one statement each", async () => {
    const counted = countStatements(t.database.db);
    const countedStore = createDerivedResultStore({ db: counted.db, build: "build-1", logger: log.logger }) as DerivedResultStore;

    await countedStore.write(STATE, new Map([["a", 1], ["b", 2], ["c", 3]]));
    await countedStore.flush();
    await countedStore.read(STATE, ["a", "b", "c", "d"]);

    expect(counted.counts).toEqual({ select: 1, insert: 1 });
  });

  it("resolves a write before it touches the database, and flush waits for it", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const slow = createDerivedResultStore({
      db: async () => {
        await gate;
        return t.database.db;
      },
      build: "build-1",
      logger: log.logger,
    }) as DerivedResultStore;

    await slow.write(STATE, new Map([["overview", 1]]));
    expect((await store.read(STATE, ["overview"])).size).toBe(0);

    let isFlushed = false;
    const flushed = slow.flush().then(() => {
      isFlushed = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(isFlushed).toBe(false);
    release();
    await flushed;
    expect((await store.read(STATE, ["overview"])).get("overview")).toBe(1);
  });

  it("makes a failed read a miss and a failed write a warning, never an error", async () => {
    const broken = createDerivedResultStore({
      db: () => {
        throw new Error("connection refused");
      },
      build: "build-1",
      logger: log.logger,
    }) as DerivedResultStore;

    await expect(broken.read(STATE, ["overview"])).resolves.toEqual(new Map());
    await expect(broken.write(STATE, new Map([["overview", 1]]))).resolves.toBeUndefined();
    await broken.flush();

    expect(log.lines.map((line) => [line.level, line.message])).toEqual([
      ["warn", "derived results: read failed"],
      ["warn", "derived results: write failed"],
    ]);
  });

  it("skips a value the structured clone cannot copy and keeps the rest", async () => {
    await store.write(STATE, new Map<string, unknown>([["fn", () => 1], ["ok", 1]]));
    await store.flush();

    expect([...(await store.read(STATE, ["fn", "ok"])).keys()]).toEqual(["ok"]);
    expect(log.lines.map((line) => line.message)).toEqual(["derived results: a value cannot be stored"]);
  });

  it("ignores an address or a part the table cannot hold", async () => {
    await store.write({ key: "" }, new Map([["overview", 1]]));
    await store.write({ key: "k", owner: "o".repeat(201) }, new Map([["overview", 1]]));
    await store.write(STATE, new Map([["", 1], ["p".repeat(201), 1]]));
    await store.flush();

    expect((await store.read({ key: "" }, ["overview"])).size).toBe(0);
    const rows = await t.database.db.execute(sql`SELECT count(*)::int AS count FROM jobs.derived_results`);
    expect(rows.rows).toEqual([{ count: 0 }]);
  });

  it("reports a miss once per state, not for a full hit, and keeps a failing onMiss to a warning", async () => {
    const misses: DerivedResultMiss[] = [];
    const watched = createDerivedResultStore({
      db: t.database.db,
      build: "build-1",
      logger: log.logger,
      onMiss: (miss) => {
        misses.push(miss);
        if (miss.state === "state-2") throw new Error("queue down");
      },
    }) as DerivedResultStore;
    await watched.write(STATE, new Map([["overview", 1]]));
    await watched.flush();

    await watched.read(STATE, ["overview"]);
    await watched.read(STATE, ["overview", "report"]);
    await watched.read(STATE, ["report"]);
    await watched.read({ key: "state-2" }, ["overview"]);
    await watched.flush();

    expect(misses).toEqual([
      { ownerId: "owner-a", state: "state-1" },
      { ownerId: "", state: "state-2" },
    ]);
    expect(log.lines.map((line) => line.message)).toEqual(["derived results: onMiss failed"]);
  });

  it("serves core's state cache across processes: a part read from the store is not computed again", async () => {
    let computed = 0;
    const compute = () => {
      computed += 1;
      return { total: 42 };
    };
    const first = createStateCache({ maxStates: 10, maxResultsPerState: 10, store });
    expect(await first.getPart(STATE, "overview", compute)).toEqual({ total: 42 });
    await new Promise((resolve) => setImmediate(resolve));
    await store.flush();

    const restarted = createStateCache({ maxStates: 10, maxResultsPerState: 10, store });
    expect(await restarted.getPart(STATE, "overview", compute)).toEqual({ total: 42 });
    expect(computed).toBe(1);
  });
});

describe("the derived result codec", () => {
  it("round-trips a value and refuses bytes that are not one", async () => {
    const decoded = await decodeDerivedResult(await encodeDerivedResult({ at: new Date(NOW) }));
    expect(decoded).toEqual({ ok: true, value: { at: new Date(NOW) } });
    expect(await decodeDerivedResult(new Uint8Array([1, 2, 3]))).toEqual({ ok: false, error: "derived_results.undecodable" });
  });
});
