import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openUndoJournal, recoverLeftJournal, UNDO_JOURNAL_SCHEMA } from "@softure-ai/testing/bench";

let database: PGlite;

beforeEach(async () => {
  database = await PGlite.create();
  await database.exec(`
    CREATE TABLE accounts (id serial PRIMARY KEY, name text NOT NULL, doubled int GENERATED ALWAYS AS (id * 2) STORED);
    CREATE TABLE notes (
      id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      account_id int NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
      body text, created_at timestamptz NOT NULL DEFAULT now(), tags jsonb);
    CREATE TABLE events (kind text, at timestamptz);
    CREATE TABLE audit (line text);
    INSERT INTO accounts (name) VALUES ('first'), ('second');
    INSERT INTO notes (account_id, body, tags) VALUES (1, 'one', '["a"]'), (1, 'two', null), (2, 'three', '{"x": 1.5}');
    INSERT INTO events VALUES ('seed', '2026-12-26T10:00:00.123456Z'), ('seed', '2026-12-26T10:00:00.123456Z');
  `);
});

afterEach(async () => {
  await database.close();
});

async function dump(): Promise<unknown[]> {
  const accounts = await database.query("SELECT * FROM accounts ORDER BY id");
  const notes = await database.query("SELECT * FROM notes ORDER BY id");
  const events = await database.query("SELECT kind, at::text FROM events ORDER BY kind, at");
  return [accounts.rows, notes.rows, events.rows];
}

describe("openUndoJournal", () => {
  it("puts inserts, updates, deletes and cascades back, with sequences and identities", async () => {
    const before = await dump();
    const journal = await openUndoJournal(database);
    await database.exec(`
      INSERT INTO accounts (name) VALUES ('third');
      UPDATE accounts SET id = 30, name = 'renamed' WHERE id = 3;
      INSERT INTO notes (account_id, body) VALUES (30, 'four');
      UPDATE notes SET body = 'changed', tags = '{"y": true}' WHERE id = 1;
      DELETE FROM accounts WHERE id = 1;
      DELETE FROM events WHERE kind = 'seed' AND ctid = (SELECT min(ctid) FROM events);
      INSERT INTO events VALUES ('new', now());
    `);
    // insert, key update, insert, update, two cascaded notes and their account, delete, insert
    expect(await journal.countWrittenRows()).toBe(9);
    expect(await journal.undo()).toBe(9);
    expect(await journal.countWrittenRows()).toBe(0);
    expect(await dump()).toEqual(before);
    await database.exec("INSERT INTO accounts (name) VALUES ('again'); INSERT INTO notes (account_id) VALUES (3);");
    const ids = await database.query<{ id: number }>("SELECT max(id) AS id FROM accounts UNION ALL SELECT max(id) FROM notes");
    expect(ids.rows.map((row) => row.id)).toEqual([3, 4]);
    expect(await journal.finish()).toEqual([]);
    expect(await dump()).toEqual(before);
    const schema = await database.query("SELECT 1 FROM pg_namespace WHERE nspname = $1", [UNDO_JOURNAL_SCHEMA]);
    expect(schema.rows).toHaveLength(0);
    await database.exec("INSERT INTO audit VALUES ('after')");
    expect(await journal.finish()).toEqual([]);
  });

  it("names the tables whose content differs at the end, and leaves excluded tables alone", async () => {
    const journal = await openUndoJournal(database, { exclude: ["audit"] });
    await database.exec("INSERT INTO audit VALUES ('kept'); TRUNCATE events;");
    expect(await journal.countWrittenRows()).toBe(0);
    expect(await journal.finish()).toEqual([{ table: "public.events", reason: "content" }]);
    expect((await database.query("SELECT * FROM audit")).rows).toEqual([{ line: "kept" }]);
  });

  it("undoes a journal a killed run left before it journals again", async () => {
    const before = await dump();
    await openUndoJournal(database);
    await database.exec("DELETE FROM accounts; INSERT INTO events VALUES ('left', now());");
    expect(await recoverLeftJournal(database)).toBe(6);
    expect(await dump()).toEqual(before);
    await openUndoJournal(database);
    await database.exec("UPDATE accounts SET name = 'x'");
    const journal = await openUndoJournal(database);
    expect(await dump()).toEqual(before);
    expect(await journal.countWrittenRows()).toBe(0);
    expect(await journal.finish()).toEqual([]);
  });

  it("settles once nothing is written for the quiet time", async () => {
    const journal = await openUndoJournal(database);
    const writes = (async () => {
      for (let index = 0; index < 3; index += 1) {
        await database.query("INSERT INTO events VALUES ($1, now())", [`late ${String(index)}`]);
        await new Promise((done) => setTimeout(done, 10));
      }
    })();
    expect(await journal.settle({ quietMs: 60 })).toBe(3);
    await writes;
    await journal.finish();
  });

  it("restores folders from a copy on every undo", async () => {
    const root = await mkdtemp(join(tmpdir(), "bench-journal-"));
    const uploads = join(root, "uploads");
    const cache = join(root, "cache");
    await mkdir(uploads);
    await writeFile(join(uploads, "kept.txt"), "kept");
    try {
      const journal = await openUndoJournal(database, { folders: [uploads, cache] });
      await writeFile(join(uploads, "kept.txt"), "changed");
      await writeFile(join(uploads, "new.txt"), "new");
      await mkdir(cache);
      await journal.undo();
      expect(await readdir(uploads)).toEqual(["kept.txt"]);
      expect(await readFile(join(uploads, "kept.txt"), "utf8")).toBe("kept");
      expect(await readdir(root)).toEqual(["uploads"]);
      await journal.finish();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("refuses to journal its own schema", async () => {
    await expect(openUndoJournal(database, { schemas: [UNDO_JOURNAL_SCHEMA] })).rejects.toThrow(/its own schema/);
  });
});
