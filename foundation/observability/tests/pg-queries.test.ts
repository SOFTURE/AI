import { describe, expect, it } from "vitest";

import { countReturnedRows, MAX_QUERY_TEXT_LENGTH, scrubQueryText, summarizeQuery } from "../src/node/pg-queries.js";

describe("scrubQueryText", () => {
  it("replaces string literals, with doubled quotes inside, by a question mark", () => {
    expect(scrubQueryText("select * from users where email = 'a@b.c' and name = 'O''Brien'")).toBe(
      "select * from users where email = ? and name = ?",
    );
  });

  it("replaces an escape string with its prefix and backslash escapes", () => {
    expect(scrubQueryText(String.raw`select E'it\'s secret', e'x' from t`)).toBe("select ?, ? from t");
  });

  it("keeps a word that ends with e before a literal", () => {
    expect(scrubQueryText("select 1 from jobs where type='render'")).toBe("select ? from jobs where type=?");
  });

  it("replaces dollar-quoted text, tagged or not", () => {
    expect(scrubQueryText("select $$secret$$, $body$a $$ b$body$ from t")).toBe("select ?, ? from t");
  });

  it("replaces integers, decimals and exponents, and keeps placeholders and digits inside names", () => {
    expect(scrubQueryText("select col1, t2.x from t2 where a = $1 and b > 42 and c < 3.5e-2 limit 50")).toBe(
      "select col1, t2.x from t2 where a = $1 and b > ? and c < ? limit ?",
    );
  });

  it("keeps quoted identifiers, even with a quote or a digit inside", () => {
    expect(scrubQueryText(`select "reels"."id", "a""b", "v2" from "reels" where "id" = $1`)).toBe(
      `select "reels"."id", "a""b", "v2" from "reels" where "id" = $1`,
    );
  });

  it("removes line and block comments, whatever they hold", () => {
    expect(scrubQueryText("select a -- token 'x' 12\nfrom t /* user 7 'y' */ where b = $1")).toBe(
      "select a from t where b = $1",
    );
  });

  it("replaces an unterminated literal or comment up to the end", () => {
    expect(scrubQueryText("select * from t where a = 'never closed")).toBe("select * from t where a = ?");
    expect(scrubQueryText("select $$open")).toBe("select ?");
    expect(scrubQueryText("select a /* open 'x'")).toBe("select a");
  });

  it("collapses whitespace and returns an empty text empty", () => {
    expect(scrubQueryText("  select\n\t a\n  from  t  ")).toBe("select a from t");
    expect(scrubQueryText("")).toBe("");
  });

  it("cuts a text longer than the limit and marks the cut", () => {
    const long = `select ${"a, ".repeat(MAX_QUERY_TEXT_LENGTH)}b from t`;

    const scrubbed = scrubQueryText(long);

    expect(scrubbed).toHaveLength(MAX_QUERY_TEXT_LENGTH);
    expect(scrubbed.endsWith("…")).toBe(true);
    expect(scrubQueryText(`select ${"x".repeat(MAX_QUERY_TEXT_LENGTH - 7)}`)).toHaveLength(MAX_QUERY_TEXT_LENGTH);
  });
});

describe("summarizeQuery", () => {
  it.each([
    [`select "id" from "reels" where "id" = $1`, { operation: "SELECT", collection: "reels", summary: "SELECT reels" }],
    [`insert into "clips" ("id") values ($1)`, { operation: "INSERT", collection: "clips", summary: "INSERT clips" }],
    [`update "jobs"."jobs" set "state" = 'done'`, { operation: "UPDATE", collection: "jobs.jobs", summary: "UPDATE jobs.jobs" }],
    ["DELETE FROM sessions WHERE expires < now()", { operation: "DELETE", collection: "sessions", summary: "DELETE sessions" }],
    [`select * from "a""b"`, { operation: "SELECT", collection: 'a"b', summary: 'SELECT a"b' }],
    ["select count(*) from (select 1) s join reels r on true", { operation: "SELECT", collection: "reels", summary: "SELECT reels" }],
  ])("names %s by its operation and first table", (text, expected) => {
    expect(summarizeQuery(text)).toEqual(expected);
  });

  it("names a statement without a table by its operation alone", () => {
    expect(summarizeQuery("select 1")).toEqual({ operation: "SELECT", summary: "SELECT" });
    expect(summarizeQuery("BEGIN")).toEqual({ operation: "BEGIN", summary: "BEGIN" });
  });

  it("names an empty or keyword-less text QUERY", () => {
    expect(summarizeQuery("")).toEqual({ operation: "QUERY", summary: "QUERY" });
    expect(summarizeQuery("(select 1)")).toEqual({ operation: "QUERY", summary: "QUERY" });
  });

  it("never takes a table name from a literal", () => {
    expect(summarizeQuery("select 'from secrets' as x")).toEqual({ operation: "SELECT", summary: "SELECT" });
  });
});

describe("countReturnedRows", () => {
  it("counts the rows a result returned", () => {
    expect(countReturnedRows({ rows: [{ id: 1 }, { id: 2 }], rowCount: 2 })).toBe(2);
    expect(countReturnedRows({ rows: [], rowCount: 0 })).toBe(0);
  });

  it("counts no returned row for a write without RETURNING, whatever it changed", () => {
    expect(countReturnedRows({ command: "UPDATE", rows: [], rowCount: 12 })).toBe(0);
  });

  it("falls back to rowCount for a result without rows", () => {
    expect(countReturnedRows({ rowCount: 5 })).toBe(5);
  });

  it("sums the results of a multi-statement query", () => {
    expect(countReturnedRows([{ rows: [{}, {}], rowCount: 2 }, { rows: [], rowCount: null }, { rows: [{}] }])).toBe(3);
  });

  it("says nothing for a result without a count", () => {
    expect(countReturnedRows({ command: "BEGIN", rowCount: null })).toBeUndefined();
    expect(countReturnedRows([])).toBeUndefined();
    expect(countReturnedRows(undefined)).toBeUndefined();
    expect(countReturnedRows("rows")).toBeUndefined();
  });
});
