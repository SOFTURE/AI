// Derived tables (docs/02-module-standard.md §3, issue #2053): a module's `derivedTables` hold rows any process can
// compute again. The migrator marks each one with the table comment DERIVED_TABLE_COMMENT at the end of every run, so
// the database itself tells every backup which rows to leave out; `pg_dump` keeps the comment with the definition, so
// a restored copy carries the marks too. A table no longer declared derived loses the mark.
import type { AnySoftureModule } from "@softure-ai/core";
import { describeError, quoteIdentifier } from "./apply.js";
import type { MigrationProblem } from "./problems.js";
import type { MigrationSession } from "./session.js";

/** The comment on a derived table. `@softure-ai/deploy` reads the same string (a repository test keeps them equal). */
export const DERIVED_TABLE_COMMENT = "softure:derived";

interface TableComment {
  readonly name: string;
  readonly comment: string | null;
}

const TABLE_COMMENTS_SQL = `SELECT c.relname AS name, obj_description(c.oid, 'pg_class') AS comment
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = $1 AND c.relkind IN ('r', 'p')`;

/**
 * Marks every existing derived table of the enabled modules and clears the mark of a module table that is no longer
 * derived. A declared table the schema lacks is skipped; another comment on a table that is not derived stays.
 */
export async function markDerivedTables(session: MigrationSession, modules: readonly AnySoftureModule[]): Promise<MigrationProblem | null> {
  for (const module of modules) {
    const schema = module.manifest.dbSchema;
    if (schema === null) continue;
    const derived = new Set(module.manifest.derivedTables ?? []);
    try {
      const comments = await session.query<TableComment>(TABLE_COMMENTS_SQL, [schema]);
      for (const { name, comment } of comments) {
        const isDerived = derived.has(name);
        if (isDerived && comment !== DERIVED_TABLE_COMMENT) {
          await session.exec(`COMMENT ON TABLE ${quoteIdentifier(schema)}.${quoteIdentifier(name)} IS '${DERIVED_TABLE_COMMENT}'`);
        } else if (!isDerived && comment === DERIVED_TABLE_COMMENT) {
          await session.exec(`COMMENT ON TABLE ${quoteIdentifier(schema)}.${quoteIdentifier(name)} IS NULL`);
        }
      }
    } catch (error) {
      return { code: "db.derived_mark_failed", module: module.id, schema, reason: describeError(error) };
    }
  }
  return null;
}
