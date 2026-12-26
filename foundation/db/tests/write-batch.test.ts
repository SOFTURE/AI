import { asc, eq, isNotNull, sql } from "drizzle-orm";
import { bigint, boolean, date, integer, jsonb, numeric, pgSchema, pgTable, real, serial, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { afterEach, describe, expect, it } from "vitest";
import { writeBatch, type DatabaseHandle, type Queryable } from "@softure-ai/db";
import { countStatements, createTestDatabase, type TestDatabase } from "@softure-ai/db/testing";
import { createTestDrivers } from "./support/drivers.js";

const app = pgSchema("app");

const mood = app.enum("Mood", ["calm", "busy"]);

const things = app.table("things", {
  mood: mood("mood"),
  id: uuid("id").primaryKey(),
  label: text("label"),
  payload: jsonb("payload").$type<{ readonly tags: readonly string[]; readonly depth?: number } | null>(),
  scores: real("scores").array(),
  score: real("score"),
  amount: numeric("amount", { precision: 30, scale: 2 }),
  views: bigint("views", { mode: "bigint" }),
  checkedAt: timestamp("checked_at", { withTimezone: true, precision: 6 }),
  due: date("due"),
  done: boolean("done").notNull().default(false),
});

const counters = pgTable("counters", {
  id: serial("id").primaryKey(),
  owner: text("owner").notNull(),
  slot: integer("slot").notNull(),
  hits: integer("hits").notNull(),
});

const IDS = [
  "00000000-0000-4000-8000-000000000001",
  "00000000-0000-4000-8000-000000000002",
  "00000000-0000-4000-8000-000000000003",
] as const;

async function seed(db: Queryable): Promise<void> {
  await db.execute(sql`set time zone 'UTC'`);
  await db.execute(sql`create schema app`);
  await db.execute(sql`create type app."Mood" as enum ('calm', 'busy')`);
  await db.execute(sql`
    create table app.things (
      id uuid primary key, mood app."Mood", label text, payload jsonb, scores real[], score real, amount numeric(30, 2), views bigint,
      checked_at timestamptz(6), due date, done boolean not null default false
    )`);
  await db.execute(sql`create table counters (id serial primary key, owner text not null, slot int not null, hits int not null)`);
  for (const id of IDS) await db.insert(things).values({ id });
}

const VALUES = [
  {
    id: IDS[0],
    mood: "busy",
    label: "café ü 'quoted' \"double\"",
    payload: { tags: ["a", "b"], depth: 2 },
    scores: [0.1, 1.5, -3.25, 1e-7],
    score: 0.1,
    amount: "12345678901234567890.12",
    views: 9007199254740993n,
    checkedAt: new Date("2026-12-25T10:00:00.123Z"),
    due: "2026-12-24",
    done: true,
  },
  {
    id: IDS[1],
    mood: null,
    label: null,
    payload: null,
    scores: [],
    score: Number.NaN,
    amount: null,
    views: null,
    checkedAt: null,
    due: null,
    done: false,
  },
  {
    id: IDS[2],
    mood: "calm",
    label: "",
    payload: { tags: [] },
    scores: [Number.POSITIVE_INFINITY],
    score: Number.NEGATIVE_INFINITY,
    amount: "-0.01",
    views: -1n,
    checkedAt: new Date("1999-01-01T00:00:00.000Z"),
    due: "1999-12-31",
    done: true,
  },
] as const;

const SET = ["mood", "label", "payload", "scores", "score", "amount", "views", "checkedAt", "due", "done"] as const;

async function readThings(db: Queryable): Promise<unknown[]> {
  return db.select().from(things).orderBy(asc(things.id));
}

describe.each(createTestDrivers())("writeBatch on $name", (driver) => {
  let handle: DatabaseHandle;

  afterEach(async () => {
    await driver.cleanup();
  });

  async function openSeeded(): Promise<Queryable> {
    handle = await driver.open();
    await seed(handle.db);
    return handle.db;
  }

  it("stores every column type exactly as a per-row update does", async () => {
    const db = await openSeeded();

    for (const row of VALUES) {
      const { id, ...values } = row;
      await db.update(things).set({ ...values, scores: [...values.scores] }).where(eq(things.id, id));
    }
    const perRow = await readThings(db);
    await db.update(things).set({ mood: null, label: "reset", payload: null, scores: null, score: null, amount: null, views: null, checkedAt: null, due: null, done: false });

    const written = await writeBatch(db, things, {
      key: "id",
      set: SET,
      rows: VALUES.map((row) => ({ ...row, scores: [...row.scores] })),
    });

    expect(written).toBe(3);
    const batched = await readThings(db);
    expect(batched).toEqual(perRow);
    expect(batched[0]).toMatchObject({ amount: "12345678901234567890.12", views: 9007199254740993n, scores: [0.1, 1.5, -3.25, 1e-7] });
  });

  it("writes only the rows the extra condition keeps, and answers how many", async () => {
    const db = await openSeeded();
    await db.update(things).set({ checkedAt: new Date("2026-01-01T00:00:00Z") }).where(eq(things.id, IDS[1]));

    const written = await writeBatch(db, things, {
      key: "id",
      set: ["label"],
      rows: IDS.map((id) => ({ id, label: `new ${id.slice(-1)}` })),
      where: isNotNull(things.checkedAt),
    });

    expect(written).toBe(1);
    const labels = (await readThings(db)).map((row) => (row as { label: string | null }).label);
    expect(labels).toEqual([null, "new 2", null]);
  });

  it("matches on a composite key and maps a serial key column to its integer type", async () => {
    const db = await openSeeded();
    await db.insert(counters).values([
      { owner: "a", slot: 1, hits: 0 },
      { owner: "a", slot: 2, hits: 0 },
      { owner: "b", slot: 1, hits: 0 },
    ]);

    expect(await writeBatch(db, counters, { key: ["owner", "slot"], set: ["hits"], rows: [{ owner: "a", slot: 2, hits: 7 }, { owner: "b", slot: 1, hits: 9 }] })).toBe(2);
    expect(await writeBatch(db, counters, { key: "id", set: ["hits"], rows: [{ id: 1, hits: 3 }] })).toBe(1);

    const rows = await db.select({ owner: counters.owner, slot: counters.slot, hits: counters.hits }).from(counters).orderBy(asc(counters.id));
    expect(rows).toEqual([
      { owner: "a", slot: 1, hits: 3 },
      { owner: "a", slot: 2, hits: 7 },
      { owner: "b", slot: 1, hits: 9 },
    ]);
  });

  it("runs inside a transaction, and a rolled-back transaction keeps no batch", async () => {
    const db = await openSeeded();

    await expect(
      db.transaction(async (tx) => {
        await writeBatch(tx, things, { key: "id", set: ["label"], rows: [{ id: IDS[0], label: "kept?" }], batchSize: 1 });
        await writeBatch(tx, things, { key: "id", set: ["label"], rows: [{ id: IDS[1], label: "kept?" }], batchSize: 1 });
        throw new Error("roll back");
      }),
    ).rejects.toThrow("roll back");

    const labels = (await readThings(db)).map((row) => (row as { label: string | null }).label);
    expect(labels).toEqual([null, null, null]);
  });
});

describe("writeBatch statement count", () => {
  let database: TestDatabase | undefined;

  afterEach(async () => {
    await database?.close();
    database = undefined;
  });

  async function openCounted(): Promise<TestDatabase> {
    database = await createTestDatabase();
    await database.db.execute(sql`create table counters (id serial primary key, owner text not null, slot int not null, hits int not null)`);
    await database.db.insert(counters).values(Array.from({ length: 5 }, (_, index) => ({ owner: "a", slot: index, hits: 0 })));
    return database;
  }

  function buildRows(count: number): { id: number; hits: number }[] {
    return Array.from({ length: count }, (_, index) => ({ id: index + 1, hits: 10 + index }));
  }

  it("sends one statement for one row, one for a full batch and one more per further batch", async () => {
    const test = await openCounted();
    const write = (count: number) => () => writeBatch(test.db, counters, { key: "id", set: ["hits"], rows: buildRows(count), batchSize: 2 });

    expect(await countStatements(test, write(1))).toBe(1);
    expect(await countStatements(test, write(2))).toBe(1);
    expect(await countStatements(test, write(3))).toBe(2);
    expect(await countStatements(test, write(5))).toBe(3);
  });

  it("sends nothing for no rows", async () => {
    const test = await openCounted();

    let written = -1;
    expect(await countStatements(test, async () => {
      written = await writeBatch(test.db, counters, { key: "id", set: ["hits"], rows: [] });
    })).toBe(0);
    expect(written).toBe(0);
  });

  it("refuses a call it cannot write, before any statement", async () => {
    const test = await openCounted();
    const refusals: [string, () => Promise<number>][] = [
      ["no columns to set", () => writeBatch(test.db, counters, { key: "id", set: [], rows: [{ id: 1 }] })],
      ["both a key and a set column", () => writeBatch(test.db, counters, { key: "id", set: ["id"], rows: [{ id: 1 }] })],
      ["not a column", () => writeBatch(test.db, counters, { key: "id", set: ["nope" as "hits"], rows: [{ id: 1, hits: 1 }] })],
      ["no value for key", () => writeBatch(test.db, counters, { key: "id", set: ["hits"], rows: [{ hits: 1 }] })],
      ["twice", () => writeBatch(test.db, counters, { key: "id", set: ["hits"], rows: [{ id: 1, hits: 1 }, { id: 1, hits: 2 }] })],
      ["batchSize", () => writeBatch(test.db, counters, { key: "id", set: ["hits"], rows: [{ id: 1, hits: 1 }], batchSize: 0 })],
    ];

    for (const [message, run] of refusals) {
      expect(await countStatements(test, async () => {
        await expect(run()).rejects.toThrow(message);
      })).toBe(0);
    }
  });
});
