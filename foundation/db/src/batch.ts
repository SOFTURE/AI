// Several independent selects in one statement (issue #2049).
import { Column, is, SQL, sql, type SQLWrapper } from "drizzle-orm";
import type { Queryable } from "./client.js";

/** A field of a flat selection: a column, or an SQL expression with an optional decoder (`sql`…`.mapWith(Number)`). */
export type BatchField = Column | SQL | SQL.Aliased;

export interface BatchPart<TRow> {
  readonly fields: Readonly<Record<string, BatchField>>;
  /** Awaitable, so a reader of one part can run it alone: `await part.query`. */
  readonly query: SQLWrapper & PromiseLike<TRow[]>;
}

export type BatchResult<TParts extends Record<string, BatchPart<unknown>>> = {
  [TKey in keyof TParts]: TParts[TKey] extends BatchPart<infer TRow> ? TRow[] : never;
};

interface Decoder {
  mapFromDriverValue: (value: unknown) => unknown;
}

// Column types the drivers hand to drizzle as text. JSON would turn them into numbers (losing digits past 2^53) or
// into ISO strings, so they travel as text and reach the decoder exactly as a plain select gives them.
const TEXT_TYPES = /^(numeric|decimal|bigint|bigserial|int8|timestamp|date|time|interval)\b/;

/**
 * One part of a batch: the select and the flat field map it was built from.
 *
 * The map decodes the rows; the row type comes from the query, so build the query from the same map
 * (`db.select(fields)`), in the same key order: columns are matched by position.
 */
export function batchPart<TRow>(
  fields: Readonly<Record<string, BatchField>>,
  query: SQLWrapper & PromiseLike<TRow[]>,
): BatchPart<TRow> {
  return { fields, query };
}

function findDecoder(field: BatchField): Decoder {
  if (is(field, Column)) return field;
  const expression = is(field, SQL.Aliased) ? field.sql : field;
  // `decoder` is drizzle's own slot for `mapWith`; without one it passes the value through. It is not typed public.
  return (expression as unknown as { decoder: Decoder }).decoder;
}

function isSentAsText(field: BatchField): boolean {
  return is(field, Column) && TEXT_TYPES.test(field.getSQLType().toLowerCase());
}

function buildPartColumn(part: BatchPart<unknown>, partIndex: number): SQL {
  const fields = Object.values(part.fields);
  const aliases = fields.map((_field, index) => sql.identifier(`c${index}`));
  const projection = fields.map((field, index) => {
    const alias = sql.identifier(`c${index}`);
    return isSentAsText(field) ? sql`(t.${alias})::text as ${alias}` : sql`t.${alias}`;
  });
  return sql`(select coalesce(json_agg(row_to_json(r)), '[]'::json) from (select ${sql.join(projection, sql`, `)} from (${part.query}) as t(${sql.join(aliases, sql`, `)})) as r) as ${sql.identifier(`p${partIndex}`)}`;
}

function decodeRows(part: BatchPart<unknown>, key: string, raw: unknown): unknown[] {
  // node-postgres and PGlite both parse a `json` column; a driver that hands over the text is parsed here.
  const rows: unknown = typeof raw === "string" ? JSON.parse(raw) : raw;
  if (!Array.isArray(rows)) {
    throw new Error(`readBatch: part "${key}" did not come back as a JSON array.`);
  }
  const fields = Object.entries(part.fields).map(([name, field], index) => ({
    name,
    column: `c${index}`,
    decoder: findDecoder(field),
  }));
  return rows.map((row: Record<string, unknown>) => {
    const decoded: Record<string, unknown> = {};
    for (const field of fields) {
      const value = row[field.column];
      // `null` never reaches a decoder, as in drizzle's own row mapping.
      decoded[field.name] = value === null || value === undefined ? null : field.decoder.mapFromDriverValue(value);
    }
    return decoded;
  });
}

/**
 * Runs every part in one statement and returns each part's rows under its key: one round trip and one snapshot
 * instead of one per part. Each part keeps its own `order by`. Takes a `Queryable`, so a batch runs inside a
 * transaction too. Only for small reads that belong together: every part's rows travel in one value.
 */
export async function readBatch<TParts extends Record<string, BatchPart<unknown>>>(
  database: Queryable,
  parts: TParts,
): Promise<BatchResult<TParts>> {
  const entries = Object.entries(parts);
  if (entries.length === 0) {
    throw new Error("readBatch: no parts.");
  }
  const columns = entries.map(([, part], partIndex) => buildPartColumn(part, partIndex));
  const result = await database.execute<Record<string, unknown>>(sql`select ${sql.join(columns, sql`, `)}`);
  const row = result.rows[0] ?? {};
  return Object.fromEntries(
    entries.map(([key, part], partIndex) => [key, decodeRows(part, key, row[`p${partIndex}`])]),
  ) as BatchResult<TParts>;
}
