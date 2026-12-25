import { afterEach, describe, expect, it } from "vitest";
import { DERIVED_TABLE_COMMENT, migrate, type DatabaseHandle } from "@softure-ai/db";
import { createFixtureModule } from "./fixtures/modules.js";
import { createTestDrivers } from "./support/drivers.js";
import { execSql, queryRows } from "./support/query.js";

function createNotes(derivedTables: readonly string[] | undefined) {
  return createFixtureModule({ id: "notes", tables: ["notes", "summaries"], ...(derivedTables === undefined ? {} : { derivedTables }) });
}

async function readComments(handle: DatabaseHandle): Promise<Record<string, string | null>> {
  const rows = await queryRows<{ name: string; comment: string | null }>(
    handle,
    "SELECT c.relname AS name, obj_description(c.oid, 'pg_class') AS comment FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'notes' AND c.relkind = 'r' ORDER BY c.relname",
  );
  return Object.fromEntries(rows.map((row) => [row.name, row.comment]));
}

describe.each(createTestDrivers())("derived tables on $name", (driver) => {
  afterEach(() => driver.cleanup());

  it("marks every derived table that exists and leaves the others alone", async () => {
    const handle = await driver.open();
    await execSql(handle, "CREATE SCHEMA notes; CREATE TABLE notes.summaries (id int); COMMENT ON TABLE notes.summaries IS 'kept by hand'");

    const result = await migrate(handle, { modules: [createNotes(["notes"])] });

    expect(result.ok).toBe(true);
    expect(await readComments(handle)).toEqual({ notes: DERIVED_TABLE_COMMENT, summaries: "kept by hand" });
  });

  it("skips a derived table that does not exist", async () => {
    const handle = await driver.open();

    const result = await migrate(handle, { modules: [createNotes(["summaries"])] });

    expect(result.ok).toBe(true);
    expect(await readComments(handle)).toEqual({ notes: null });
  });

  it("marks the tables on a run with nothing pending, and clears the mark of a table no longer derived", async () => {
    const handle = await driver.open();
    expect((await migrate(handle, { modules: [createNotes(undefined)] })).ok).toBe(true);
    expect(await readComments(handle)).toEqual({ notes: null });

    expect((await migrate(handle, { modules: [createNotes(["notes"])] })).ok).toBe(true);
    expect(await readComments(handle)).toEqual({ notes: DERIVED_TABLE_COMMENT });

    expect((await migrate(handle, { modules: [createNotes([])] })).ok).toBe(true);
    expect(await readComments(handle)).toEqual({ notes: null });
  });
});
