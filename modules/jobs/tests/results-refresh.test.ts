// Reader marks, the refresh and warm-up jobs, and the upkeep of derived results.
import type { Queryable } from "@softure-ai/db";
import {
  createDerivedResultStore,
  deleteDerivedResults,
  enqueueResultRefresh,
  listRecentResultOwners,
  markResultReader,
  pruneDerivedResults,
  resetResultReaderMarks,
  warmRecentResultOwners,
  type DerivedResultStore,
} from "@softure-ai/jobs/results";
import { getJob } from "@softure-ai/jobs/server";
import { sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestJobs, NOW, type TestJobs } from "./support.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const QUEUE = "ai.reply";

function createWarnings(): { messages: string[]; logger: { info: () => void; warn: (message: string) => void; error: () => void } } {
  const messages: string[] = [];
  return { messages, logger: { info: () => undefined, warn: (message) => messages.push(message), error: () => undefined } };
}

async function readMarks(db: Queryable): Promise<unknown[]> {
  const result = await db.execute(sql`SELECT owner_id, reader, last_read_on::text AS day FROM jobs.result_readers ORDER BY owner_id, reader`);
  return result.rows;
}

async function countResults(db: Queryable): Promise<number> {
  const result = await db.execute(sql`SELECT count(*)::int AS count FROM jobs.derived_results`);
  return (result.rows[0] as { count: number }).count;
}

describe("reader marks", () => {
  let t: TestJobs;

  beforeEach(async () => {
    resetResultReaderMarks();
    t = await createTestJobs();
  });

  afterEach(async () => {
    await t.database.close();
  });

  it("records an owner and reader once a day and moves the day forward only", async () => {
    await markResultReader(t.ctx, { ownerId: "owner-a", reader: "page" });
    await markResultReader(t.ctx, { ownerId: "owner-a", reader: "page" });
    await markResultReader(t.ctx, { ownerId: "owner-a", reader: "mcp.tool" });
    expect(await readMarks(t.database.db)).toEqual([
      { owner_id: "owner-a", reader: "mcp.tool", day: "2026-09-15" },
      { owner_id: "owner-a", reader: "page", day: "2026-09-15" },
    ]);

    t.clock.advance(DAY_MS);
    await markResultReader(t.ctx, { ownerId: "owner-a", reader: "page" });
    resetResultReaderMarks();
    t.clock.set(NOW);
    await markResultReader(t.ctx, { ownerId: "owner-a", reader: "page" });

    expect(await readMarks(t.database.db)).toEqual([
      { owner_id: "owner-a", reader: "mcp.tool", day: "2026-09-15" },
      { owner_id: "owner-a", reader: "page", day: "2026-09-16" },
    ]);
  });

  it("writes once per owner, reader and day in a process", async () => {
    await markResultReader(t.ctx, { ownerId: "owner-a", reader: "page" });
    await t.database.db.execute(sql`DELETE FROM jobs.result_readers`);
    await markResultReader(t.ctx, { ownerId: "owner-a", reader: "page" });
    expect(await readMarks(t.database.db)).toEqual([]);
  });

  it("turns an invalid mark and a database failure into warnings", async () => {
    const warnings = createWarnings();
    await markResultReader(t.ctx, { ownerId: "", reader: "page" }, { logger: warnings.logger });
    await markResultReader(t.ctx, { ownerId: "owner-a", reader: "Page!" }, { logger: warnings.logger });
    await t.database.close();
    await expect(markResultReader(t.ctx, { ownerId: "owner-a", reader: "page" }, { logger: warnings.logger })).resolves.toBeUndefined();
    t = await createTestJobs();

    expect(warnings.messages).toEqual([
      "derived results: invalid reader mark",
      "derived results: invalid reader mark",
      "derived results: reader mark failed",
    ]);
  });

  it("lists the owners read within the last days, the most recent first, capped", async () => {
    await markResultReader(t.ctx, { ownerId: "old", reader: "page" });
    t.clock.advance(3 * DAY_MS);
    await markResultReader(t.ctx, { ownerId: "middle", reader: "page" });
    t.clock.advance(4 * DAY_MS);
    await markResultReader(t.ctx, { ownerId: "new", reader: "page" });
    await markResultReader(t.ctx, { ownerId: "middle", reader: "mcp.tool" });

    expect(await listRecentResultOwners(t.ctx)).toEqual(["middle", "new"]);
    expect(await listRecentResultOwners(t.ctx, { days: 8 })).toEqual(["middle", "new", "old"]);
    expect(await listRecentResultOwners(t.ctx, { days: 8, limit: 1 })).toEqual(["middle"]);
    await expect(listRecentResultOwners(t.ctx, { days: 0 })).rejects.toThrow(RangeError);
    await expect(listRecentResultOwners(t.ctx, { limit: 1.5 })).rejects.toThrow(RangeError);
  });

  it("returns no owners before anything was read", async () => {
    expect(await listRecentResultOwners(t.ctx)).toEqual([]);
  });
});

describe("refresh jobs", () => {
  let t: TestJobs;

  beforeEach(async () => {
    resetResultReaderMarks();
    t = await createTestJobs();
  });

  afterEach(async () => {
    await t.database.close();
  });

  it("enqueues one refresh per owner while one is live, due after the delay", async () => {
    const first = await enqueueResultRefresh(t.ctx, { queue: QUEUE, ownerId: "owner-a" });
    const second = await enqueueResultRefresh(t.ctx, { queue: QUEUE, ownerId: "owner-a" });
    const other = await enqueueResultRefresh(t.ctx, { queue: QUEUE, ownerId: "owner-b", delaySeconds: 0 });

    expect(second).toEqual({ id: first.id, isDuplicate: true });
    expect(other.isDuplicate).toBe(false);
    const job = await getJob(t.ctx, first.id);
    expect(job?.payload).toEqual({ ownerId: "owner-a" });
    expect(job?.runAt).toEqual(new Date(NOW.getTime() + 20_000));
  });

  it("refuses an unknown queue like enqueueJob", async () => {
    await expect(enqueueResultRefresh(t.ctx, { queue: "nope", ownerId: "owner-a" })).rejects.toThrow();
  });

  it("warms every owner read lately and counts only the jobs it added", async () => {
    await markResultReader(t.ctx, { ownerId: "owner-a", reader: "page" });
    await markResultReader(t.ctx, { ownerId: "owner-b", reader: "page" });
    await enqueueResultRefresh(t.ctx, { queue: QUEUE, ownerId: "owner-a" });

    expect(await warmRecentResultOwners(t.ctx, { queue: QUEUE })).toBe(1);
    expect(await warmRecentResultOwners(t.ctx, { queue: QUEUE })).toBe(0);
  });

  it("calls the refresh from a store miss", async () => {
    const store = createDerivedResultStore({
      db: t.database.db,
      build: "build-1",
      onMiss: async ({ ownerId }) => {
        await enqueueResultRefresh(t.ctx, { queue: QUEUE, ownerId });
      },
    }) as DerivedResultStore;

    await store.read({ key: "state-1", owner: "owner-a" }, ["overview"]);
    await store.read({ key: "state-2", owner: "owner-a" }, ["overview"]);
    await store.flush();

    const jobs = await t.database.db.execute(sql`SELECT payload FROM jobs.jobs`);
    expect(jobs.rows).toEqual([{ payload: { ownerId: "owner-a" } }]);
  });
});

describe("upkeep of derived results", () => {
  let t: TestJobs;
  let store: DerivedResultStore;

  beforeEach(async () => {
    resetResultReaderMarks();
    t = await createTestJobs();
    store = createDerivedResultStore({ db: t.database.db, build: "build-1", clock: t.clock }) as DerivedResultStore;
  });

  afterEach(async () => {
    await t.database.close();
  });

  it("deletes other builds, past days and rows past their age, and keeps the rest", async () => {
    const otherBuild = createDerivedResultStore({ db: t.database.db, build: "build-0", clock: t.clock }) as DerivedResultStore;
    await otherBuild.write({ key: "s", owner: "o" }, new Map([["old-build", 1]]));
    await store.write({ key: "s", owner: "o", day: "2026-09-14" }, new Map([["yesterday", 1]]));
    await store.write({ key: "s", owner: "o", day: "2026-09-15" }, new Map([["today", 1]]));
    await store.write({ key: "u", owner: "o" }, new Map([["undated", 1]]));
    await otherBuild.flush();
    await store.flush();
    t.clock.set(new Date(NOW.getTime() - 40 * DAY_MS));
    await store.write({ key: "aged", owner: "o" }, new Map([["aged", 1]]));
    await store.flush();
    t.clock.set(NOW);

    const pruned = await pruneDerivedResults(t.ctx, { build: "build-1" });

    expect(pruned).toEqual({ results: 3, readers: 0 });
    const rows = await t.database.db.execute(sql`SELECT part FROM jobs.derived_results ORDER BY part`);
    expect(rows.rows).toEqual([{ part: "today" }, { part: "undated" }]);
  });

  it("deletes reader marks older than the reader days", async () => {
    await markResultReader(t.ctx, { ownerId: "old", reader: "page" });
    t.clock.advance(31 * DAY_MS);
    await markResultReader(t.ctx, { ownerId: "new", reader: "page" });

    expect(await pruneDerivedResults(t.ctx, { build: "build-1" })).toEqual({ results: 0, readers: 1 });
    expect(await listRecentResultOwners(t.ctx, { days: 100 })).toEqual(["new"]);
  });

  it("refuses a bad build or bound", async () => {
    await expect(pruneDerivedResults(t.ctx, { build: "" })).rejects.toThrow(RangeError);
    await expect(pruneDerivedResults(t.ctx, { build: "b", maxAgeDays: 0 })).rejects.toThrow(RangeError);
  });

  it("deletes every result and mark of one owner", async () => {
    await store.write({ key: "s", owner: "a" }, new Map([["x", 1], ["y", 2]]));
    await store.write({ key: "s", owner: "b" }, new Map([["x", 1]]));
    await store.flush();
    await markResultReader(t.ctx, { ownerId: "a", reader: "page" });

    expect(await deleteDerivedResults(t.ctx, "a")).toBe(2);
    expect(await countResults(t.database.db)).toBe(1);
    expect(await readMarks(t.database.db)).toEqual([]);
  });
});
