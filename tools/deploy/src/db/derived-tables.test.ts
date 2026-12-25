import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  DERIVED_TABLE_COMMENT,
  listDerivedTables,
  mergeExcludedTables,
  omitDerivedTables,
  parseDerivedTablesSnapshot,
} from "./derived-tables.js";

describe("listDerivedTables", () => {
  let database: PGlite;

  beforeEach(async () => {
    database = new PGlite();
    await database.exec(`
      CREATE TABLE users (id int);
      COMMENT ON TABLE users IS 'the people';
      CREATE SCHEMA jobs;
      CREATE TABLE jobs.runs (id int);
      CREATE TABLE jobs.result_readers (id int);
      CREATE TABLE jobs.derived_results (id int);
      COMMENT ON TABLE jobs.result_readers IS '${DERIVED_TABLE_COMMENT}';
      COMMENT ON TABLE jobs.derived_results IS '${DERIVED_TABLE_COMMENT}';
      CREATE VIEW jobs.marked_view AS SELECT 1 AS id;
      COMMENT ON VIEW jobs.marked_view IS '${DERIVED_TABLE_COMMENT}';
    `);
  });

  afterEach(async () => {
    await database.close();
  });

  it("lists the tables carrying the mark, sorted, and no other table or view", async () => {
    expect(await listDerivedTables(database)).toEqual(["jobs.derived_results", "jobs.result_readers"]);
  });

  it("lists none in a database without marks", async () => {
    await database.exec("COMMENT ON TABLE jobs.result_readers IS NULL; COMMENT ON TABLE jobs.derived_results IS NULL");
    expect(await listDerivedTables(database)).toEqual([]);
  });
});

describe("parseDerivedTablesSnapshot", () => {
  it("reads the JSON array psql prints and leaves out a name that is not schema.table in lower snake case", () => {
    expect(parseDerivedTablesSnapshot('["jobs.derived_results","Odd.Name"]\n')).toEqual({ ok: true, value: ["jobs.derived_results"] });
    expect(parseDerivedTablesSnapshot("[]")).toEqual({ ok: true, value: [] });
  });

  it("refuses an empty or malformed snapshot", () => {
    expect(parseDerivedTablesSnapshot(" ")).toEqual({ ok: false, problem: "the derived-tables snapshot is empty" });
    expect(parseDerivedTablesSnapshot("{")).toEqual({ ok: false, problem: "the derived-tables snapshot is not JSON" });
    expect(parseDerivedTablesSnapshot('{"a":1}')).toEqual({ ok: false, problem: "the derived-tables snapshot is not a list of table names" });
  });
});

describe("mergeExcludedTables and omitDerivedTables", () => {
  it("adds each derived table once to the exclusions, and drops them from a list of tables", () => {
    expect(mergeExcludedTables(["security.rate_limits", "jobs.runs"], ["jobs.runs", "jobs.derived_results"])).toEqual([
      "security.rate_limits",
      "jobs.runs",
      "jobs.derived_results",
    ]);
    expect(omitDerivedTables(["users", "jobs.derived_results", "billing.plans"], ["jobs.derived_results"])).toEqual(["users", "billing.plans"]);
  });
});
