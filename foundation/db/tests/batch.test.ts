import { asc, getTableColumns, sql } from "drizzle-orm";
import { bigint, boolean, date, integer, numeric, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { afterEach, describe, expect, it } from "vitest";
import { batchPart, readBatch, type DatabaseHandle, type Queryable } from "@softure-ai/db";
import { createTestDrivers } from "./support/drivers.js";

const notes = pgTable("notes", {
  id: integer("id").primaryKey(),
  title: text("title").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true, precision: 6 }).notNull(),
  createdText: timestamp("created_text", { withTimezone: true, precision: 6, mode: "string" }),
  due: date("due", { mode: "date" }),
  amount: numeric("amount", { precision: 30, scale: 2 }),
  views: bigint("views", { mode: "bigint" }),
  done: boolean("done").notNull(),
});

const tags = pgTable("tags", {
  id: integer("id").primaryKey(),
  noteId: integer("note_id").notNull(),
  title: text("title").notNull(),
});

async function seed(db: Queryable): Promise<void> {
  await db.execute(sql`set time zone 'UTC'`);
  await db.execute(sql`
    create table notes (
      id int primary key, title text not null, created_at timestamptz(6) not null, created_text timestamptz(6),
      due date, amount numeric(30, 2), views bigint, done boolean not null
    )`);
  await db.execute(sql`create table tags (id int primary key, note_id int not null, title text not null)`);
  await db.execute(sql`
    insert into notes values
      (1, 'first', '2026-12-25 10:00:00.000001+00', '2026-12-25 10:00:00.000001+00', '2026-12-24',
        '12345678901234567890.12', 9007199254740993, true),
      (2, 'second', '2026-12-25 10:00:00.000002+00', null, null, null, null, false),
      (3, 'third', '2026-12-25 10:00:00.000000+00', null, null, null, null, false)`);
  await db.execute(sql`insert into tags values (10, 1, 'red'), (11, 1, 'blue'), (12, 2, 'green')`);
}

describe.each(createTestDrivers())("readBatch on $name", (driver) => {
  let handle: DatabaseHandle;

  afterEach(async () => {
    await driver.cleanup();
  });

  async function openSeeded(): Promise<Queryable> {
    handle = await driver.open();
    await seed(handle.db);
    return handle.db;
  }

  it("decodes every part like a plain select, and keeps each part's order down to the microsecond", async () => {
    const db = await openSeeded();
    const fields = getTableColumns(notes);

    const batch = await readBatch(db, {
      notes: batchPart(fields, db.select(fields).from(notes).orderBy(asc(notes.createdAt))),
    });
    const plain = await db.select(fields).from(notes).orderBy(asc(notes.createdAt));

    expect(batch.notes).toEqual(plain);
    expect(batch.notes.map((note) => note.id)).toEqual([3, 1, 2]);
    expect(batch.notes[1]).toEqual({
      id: 1,
      title: "first",
      createdAt: new Date("2026-12-25T10:00:00.000Z"),
      createdText: plain[1]?.createdText,
      due: plain[1]?.due,
      amount: "12345678901234567890.12",
      views: 9007199254740993n,
      done: true,
    });
    expect(typeof batch.notes[1]?.createdText).toBe("string");
  });

  it("never hands null to a decoder and answers an empty part with an empty list", async () => {
    const db = await openSeeded();
    const fields = { id: notes.id, due: notes.due, views: notes.views };

    const batch = await readBatch(db, {
      blanks: batchPart(fields, db.select(fields).from(notes).where(sql`${notes.id} = 2`)),
      none: batchPart(fields, db.select(fields).from(notes).where(sql`false`)),
    });

    expect(batch).toEqual({ blanks: [{ id: 2, due: null, views: null }], none: [] });
  });

  it("applies an expression's mapWith decoder and passes an undecoded expression through", async () => {
    const db = await openSeeded();
    const fields = {
      tagCount: sql<number>`count(*)`.mapWith(Number),
      label: sql<string>`'tags'`.as("label"),
    };

    const batch = await readBatch(db, { counts: batchPart(fields, db.select(fields).from(tags)) });

    expect(batch.counts).toEqual([{ tagCount: 3, label: "tags" }]);
  });

  it("reads same-named columns of two tables in one part", async () => {
    const db = await openSeeded();
    const fields = { noteTitle: notes.title, tagTitle: tags.title };

    const batch = await readBatch(db, {
      pairs: batchPart(fields, db.select(fields).from(tags).innerJoin(notes, sql`${notes.id} = ${tags.noteId}`).orderBy(asc(tags.id))),
    });

    expect(batch.pairs).toEqual([
      { noteTitle: "first", tagTitle: "red" },
      { noteTitle: "first", tagTitle: "blue" },
      { noteTitle: "second", tagTitle: "green" },
    ]);
  });

  it("runs inside a transaction and sees its uncommitted rows", async () => {
    const db = await openSeeded();
    const fields = { id: tags.id };

    const inside = await db.transaction(async (tx) => {
      await tx.insert(tags).values({ id: 13, noteId: 3, title: "new" });
      return readBatch(tx, { tags: batchPart(fields, tx.select(fields).from(tags).orderBy(asc(tags.id))) });
    });

    expect(inside.tags.map((tag) => tag.id)).toEqual([10, 11, 12, 13]);
  });

  it("lets a part's query run alone", async () => {
    const db = await openSeeded();
    const fields = { id: notes.id };
    const part = batchPart(fields, db.select(fields).from(notes).orderBy(asc(notes.id)));

    expect(await part.query).toEqual([{ id: 1 }, { id: 2 }, { id: 3 }]);
  });

  it("refuses a batch with no parts", async () => {
    const db = await openSeeded();

    await expect(readBatch(db, {})).rejects.toThrow("readBatch: no parts.");
  });
});
