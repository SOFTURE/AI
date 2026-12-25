// Derived tables (issue #2053): the `@softure-ai/db` migrator marks every table a module declares in its manifest's
// `derivedTables` with the comment DERIVED_TABLE_COMMENT. Their rows can be computed again, so every backup leaves them
// out (the definitions stay) and a restored copy's row counts skip them. The database is read, not the app's modules:
// no dump path (the tools image, a host without a server) has the modules, and a restored copy carries the marks too.
import { z } from "zod";
import { TABLE_NAME_PATTERN, type Queryable } from "./row-counts.js";
import type { SnapshotResult } from "./snapshot-query.js";

/** The comment `@softure-ai/db` gives a derived table (a repository test keeps the two packages' strings equal). */
export const DERIVED_TABLE_COMMENT = "softure:derived";

/**
 * One statement that prints the marked tables as one JSON array of `schema.table`, sorted: run through `pg` or
 * `psql -At` in the database's own container (`--stdin`).
 */
export function buildDerivedTablesQuery(): string {
  return (
    "SELECT coalesce(json_agg(n.nspname || '.' || c.relname ORDER BY n.nspname, c.relname), '[]'::json)::text AS snapshot " +
    "FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace " +
    `WHERE c.relkind IN ('r', 'p') AND obj_description(c.oid, 'pg_class') = '${DERIVED_TABLE_COMMENT}'`
  );
}

/**
 * The marked tables from the text `buildDerivedTablesQuery` printed. A name that is not `schema.table` in lower snake
 * case is left out: it cannot come from a manifest, and its rows stay in the backup.
 */
export function parseDerivedTablesSnapshot(text: string): SnapshotResult<string[]> {
  const trimmed = text.trim();
  if (trimmed === "") return { ok: false, problem: "the derived-tables snapshot is empty" };
  let json: unknown;
  try {
    json = JSON.parse(trimmed);
  } catch {
    return { ok: false, problem: "the derived-tables snapshot is not JSON" };
  }
  const parsed = z.array(z.string()).safeParse(json);
  if (!parsed.success) return { ok: false, problem: "the derived-tables snapshot is not a list of table names" };
  return { ok: true, value: parsed.data.filter((table) => TABLE_NAME_PATTERN.test(table)) };
}

/** The marked tables of the database `client` is connected to, as `schema.table`, sorted. */
export async function listDerivedTables(client: Queryable): Promise<string[]> {
  const result = await client.query<{ snapshot: string }>(buildDerivedTablesQuery());
  const parsed = parseDerivedTablesSnapshot(result.rows[0]?.snapshot ?? "");
  // The statement always returns one JSON array; anything else is a bug in it.
  if (!parsed.ok) throw new Error(`listDerivedTables: ${parsed.problem}`);
  return parsed.value;
}

/** `tables` without the derived ones, in their order. */
export function omitDerivedTables(tables: readonly string[], derived: readonly string[]): string[] {
  const skipped = new Set(derived);
  return tables.filter((table) => !skipped.has(table));
}

/** `excludeTableData` with every derived table added once, in order: the list a dump passes to pg_dump. */
export function mergeExcludedTables(excludeTableData: readonly string[], derived: readonly string[]): string[] {
  return [...new Set([...excludeTableData, ...derived])];
}
