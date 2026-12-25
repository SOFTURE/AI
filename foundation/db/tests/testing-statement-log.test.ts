import { sql } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { countStatements, createTestDatabase, recordStatements, type StatementLogTarget, type TestDatabase } from "@softure-ai/db/testing";
import { createNotesModule } from "./fixtures/modules.js";

const MODULES = [createNotesModule()];
const held: TestDatabase[] = [];

async function open(): Promise<TestDatabase> {
  const database = await createTestDatabase(MODULES);
  held.push(database);
  return database;
}

/** A save written the slow way: one insert per title, inside one transaction. */
async function saveEach(database: TestDatabase, titles: readonly string[]): Promise<void> {
  await database.db.transaction(async (tx) => {
    for (const title of titles) {
      await tx.execute(sql`insert into notes.notes (title) values (${title})`);
    }
  });
}

/** The same save in one statement. */
async function saveAll(database: TestDatabase, titles: readonly string[]): Promise<void> {
  await database.db.execute(sql`insert into notes.notes (title) select jsonb_array_elements_text(${JSON.stringify(titles)}::jsonb)`);
}

function titles(count: number): string[] {
  return Array.from({ length: count }, (_, index) => `note ${String(index)}`);
}

afterEach(async () => {
  await Promise.all(held.splice(0).map((database) => database.close()));
});

describe("recordStatements (#2050)", () => {
  it("lists plain statements in order, with no transaction", async () => {
    const database = await open();
    const log = await recordStatements(database, async () => {
      await database.db.execute(sql`insert into notes.notes (title) values ('a')`);
      await database.db.execute(sql`select count(*) from notes.notes`);
    });
    expect(log).toEqual({
      statements: ["insert into notes.notes (title) values ('a')", "select count(*) from notes.notes"],
      inTransaction: [],
      transactions: 0,
    });
  });

  it("counts the statements of a transaction, lists them in both lists and counts the transaction", async () => {
    const database = await open();
    const log = await recordStatements(database, async () => {
      await database.db.execute(sql`select 1`);
      await saveEach(database, ["a", "b"]);
    });
    const inserts = ["insert into notes.notes (title) values ($1)", "insert into notes.notes (title) values ($1)"];
    expect(log).toEqual({ statements: ["select 1", ...inserts], inTransaction: inserts, transactions: 1 });
  });

  it("counts a nested transaction's savepoints as statements of the outer transaction", async () => {
    const database = await open();
    const log = await recordStatements(database.db, async () => {
      await database.db.transaction(async (tx) => {
        await tx.transaction(async (inner) => {
          await inner.execute(sql`select 2`);
        });
      });
    });
    const expected = ["savepoint sp1", "select 2", "release savepoint sp1"];
    expect(log).toEqual({ statements: expected, inTransaction: expected, transactions: 1 });
  });

  it("counts exec calls on the client and on a transaction, one per call", async () => {
    const database = await open();
    const log = await recordStatements(database, async () => {
      await database.client.exec("select 1; select 2");
      await database.client.transaction(async (tx) => {
        await tx.exec("select 3");
      });
    });
    expect(log).toEqual({ statements: ["select 1; select 2", "select 3"], inTransaction: ["select 3"], transactions: 1 });
  });

  it("does not grow with the data when the save is one statement, and grows when it loops", async () => {
    const database = await open();
    expect(await countStatements(database, () => saveAll(database, titles(3)))).toBe(1);
    expect(await countStatements(database, () => saveAll(database, titles(30)))).toBe(1);
    expect(await countStatements(database, () => saveEach(database, titles(3)))).toBe(3);
    expect(await countStatements(database, () => saveEach(database, titles(30)))).toBe(30);
  });

  it("puts the database back after a throw, with the pool-inside-transaction guard still in place", async () => {
    const database = await open();
    const readMethods = (): unknown[] => ["query", "exec", "transaction"].map((method) => Object.getOwnPropertyDescriptor(database.client, method)?.value as unknown);
    const before = readMethods();
    const failure = recordStatements(database, async () => {
      await database.db.execute(sql`select 1`);
      throw new Error("save failed");
    });
    await expect(failure).rejects.toThrow("save failed");
    expect(readMethods()).toEqual(before);
    const after = await recordStatements(database, () => database.db.execute(sql`select 2`));
    expect(after.statements).toEqual(["select 2"]);
    await expect(database.db.transaction(() => database.db.execute(sql`select 3`))).rejects.toThrow();
  });

  it("throws for a handle without a PGlite client instead of counting zero", async () => {
    const wrongHandles = [{ client: undefined }, { $client: { query: () => Promise.resolve() } }, {}] as unknown as StatementLogTarget[];
    for (const handle of wrongHandles) {
      await expect(recordStatements(handle, () => Promise.resolve())).rejects.toThrow(
        "recordStatements: the handle has no PGlite client; pass a test database from createTestDatabase or its drizzle db",
      );
    }
  });

  it("refuses a second recording on the same database while one runs", async () => {
    const database = await open();
    let second: Promise<unknown> = Promise.resolve();
    await recordStatements(database, async () => {
      second = recordStatements(database, () => Promise.resolve());
      await second.catch(() => undefined);
    });
    await expect(second).rejects.toThrow("recordStatements: a recording on this database is already running; run them one after another");
  });
});
