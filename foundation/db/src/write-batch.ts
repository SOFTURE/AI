// Many rows of one table updated, each with its own values, in one statement per batch (issue #2098).
import { getTableColumns, getTableName, sql, type Column, type SQL } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import type { Queryable } from "./client.js";

/** Rows per statement when `batchSize` is not given. */
export const DEFAULT_WRITE_BATCH_SIZE = 500;

type ColumnName<TTable extends PgTable> = keyof TTable["_"]["columns"] & string;

export interface WriteBatchOptions<TTable extends PgTable, TKey extends ColumnName<TTable>, TSet extends ColumnName<TTable>> {
  /** The column (property name) that matches a row to its target, or several for a composite key. */
  readonly key: TKey | readonly TKey[];
  /** The columns (property names) each row writes. */
  readonly set: readonly TSet[];
  /** One entry per target row: its key value(s) and the values to write. */
  readonly rows: readonly Pick<TTable["$inferInsert"], TKey | TSet>[];
  /** An extra condition on the target row, written with the table's own columns (`isNotNull(table.checkedAt)`). */
  readonly where?: SQL;
  /** Rows per statement (default 500). */
  readonly batchSize?: number;
}

interface BatchColumn {
  readonly property: string;
  readonly column: Column;
  readonly isJson: boolean;
}

// Pseudo-types a column definition list does not accept.
const SERIAL_TYPES: Readonly<Record<string, string>> = { serial: "integer", bigserial: "bigint", smallserial: "smallint" };

interface EnumSource {
  readonly enum: { readonly enumName: string; readonly schema?: string };
}

function findRecordsetType(column: Column): SQL {
  // drizzle names an enum bare and unquoted; an enum of another schema needs its schema to resolve.
  if (column.columnType === "PgEnumColumn" || column.columnType === "PgEnumObjectColumn") {
    const { enumName, schema } = (column as unknown as EnumSource).enum;
    const name = sql.identifier(enumName);
    return schema === undefined ? sql`${name}` : sql`${sql.identifier(schema)}.${name}`;
  }
  const type = column.getSQLType();
  return sql.raw(SERIAL_TYPES[type.toLowerCase()] ?? type);
}

function resolveColumns(columns: Readonly<Record<string, Column>>, names: readonly string[]): BatchColumn[] {
  return names.map((property) => {
    const column = columns[property];
    if (column === undefined) {
      throw new Error(`writeBatch: "${property}" is not a column of the table.`);
    }
    return { property, column, isJson: column.columnType === "PgJson" || column.columnType === "PgJsonb" };
  });
}

function toJsonValue(target: BatchColumn, value: unknown): unknown {
  if (value === null || value === undefined) return null;
  // A json column's driver value is its JSON text; inside the JSON parameter it travels as the value itself.
  if (target.isJson) return value;
  const driverValue: unknown = target.column.mapToDriverValue(value);
  if (driverValue === null || typeof driverValue === "string" || typeof driverValue === "boolean") return driverValue;
  if (typeof driverValue === "bigint") return driverValue.toString();
  if (typeof driverValue === "number") {
    // JSON has no NaN or Infinity; the float input functions read these spellings.
    if (Number.isNaN(driverValue)) return "NaN";
    if (!Number.isFinite(driverValue)) return driverValue > 0 ? "Infinity" : "-Infinity";
    return driverValue;
  }
  throw new Error(`writeBatch: the value of "${target.property}" does not travel as JSON (${typeof driverValue}).`);
}

function readKey(keys: readonly BatchColumn[], row: Readonly<Record<string, unknown>>): string {
  return JSON.stringify(
    keys.map((key) => {
      const value = row[key.property];
      if (value === null || value === undefined) {
        throw new Error(`writeBatch: a row has no value for key "${key.property}".`);
      }
      return toJsonValue(key, value);
    }),
  );
}

function buildStatement(input: {
  table: PgTable;
  keys: readonly BatchColumn[];
  sets: readonly BatchColumn[];
  records: readonly Record<string, unknown>[];
  where: SQL | undefined;
}): SQL {
  const { table, keys, sets, records, where } = input;
  const tableName = sql.identifier(getTableName(table));
  const source = sql.identifier("v");
  const definitions = [...keys, ...sets].map(({ column }) => sql`${sql.identifier(column.name)} ${findRecordsetType(column)}`);
  const assignments = sets.map(({ column }) => sql`${sql.identifier(column.name)} = ${source}.${sql.identifier(column.name)}`);
  const matches = keys.map(({ column }) => sql`${tableName}.${sql.identifier(column.name)} = ${source}.${sql.identifier(column.name)}`);
  if (where !== undefined) matches.push(sql`(${where})`);
  return sql`update ${table} set ${sql.join(assignments, sql`, `)} from jsonb_to_recordset(${JSON.stringify(records)}::jsonb) as ${source}(${sql.join(definitions, sql`, `)}) where ${sql.join(matches, sql` and `)}`;
}

function readAffected(result: unknown): number {
  const { rowCount, affectedRows } = result as { rowCount?: number | null; affectedRows?: number };
  return rowCount ?? affectedRows ?? 0;
}

/**
 * Updates many rows of `table`, each with its own values, in one `update ... from jsonb_to_recordset($1)` statement
 * per `batchSize` rows; answers the number of rows written. Values pass through each column's own driver mapping and
 * are cast to its SQL type, so they land as a per-row `update().set()` would store them. Takes a `Queryable`: pass a
 * transaction when several batches must land together. An empty `rows` sends nothing.
 */
export async function writeBatch<TTable extends PgTable, TKey extends ColumnName<TTable>, TSet extends ColumnName<TTable>>(
  database: Queryable,
  table: TTable,
  options: WriteBatchOptions<TTable, TKey, TSet>,
): Promise<number> {
  const batchSize = options.batchSize ?? DEFAULT_WRITE_BATCH_SIZE;
  if (!Number.isInteger(batchSize) || batchSize < 1) {
    throw new Error(`writeBatch: batchSize must be a positive integer, got ${String(batchSize)}.`);
  }
  if (options.set.length === 0) {
    throw new Error("writeBatch: no columns to set.");
  }
  const columns = getTableColumns(table) as Record<string, Column>;
  const keyNames: readonly string[] = typeof options.key === "string" ? [options.key] : options.key;
  const keys = resolveColumns(columns, keyNames);
  const sets = resolveColumns(columns, options.set);
  const shared = sets.find((target) => keyNames.includes(target.property));
  if (shared !== undefined) {
    throw new Error(`writeBatch: "${shared.property}" is both a key and a set column.`);
  }

  const seen = new Set<string>();
  const records = options.rows.map((row: Readonly<Record<string, unknown>>) => {
    const key = readKey(keys, row);
    if (seen.has(key)) {
      throw new Error(`writeBatch: key ${key} appears twice; each target row takes one set of values.`);
    }
    seen.add(key);
    const record: Record<string, unknown> = {};
    for (const target of [...keys, ...sets]) record[target.column.name] = toJsonValue(target, row[target.property]);
    return record;
  });

  let written = 0;
  for (let start = 0; start < records.length; start += batchSize) {
    const statement = buildStatement({ table, keys, sets, records: records.slice(start, start + batchSize), where: options.where });
    written += readAffected(await database.execute(statement));
  }
  return written;
}
