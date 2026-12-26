# Research: db-write-batch-2098

## Findings
- `readBatch` (`foundation/db/src/batch.ts`) takes a `Queryable` and builds SQL with drizzle's `sql` template; the new
  helper follows the same shape and lives beside it.
- A drizzle column exposes `name` (the database name), `getSQLType()` (e.g. `real[]`, `timestamp(6) with time zone`,
  `numeric(30, 2)`, `jsonb`, `serial`) and `mapToDriverValue` (what a plain `update().set()` binds). Driver values are
  strings, numbers, booleans or `null`, except `json`/`jsonb`, whose driver value is the `JSON.stringify` text: inside a
  JSON parameter that text would land as a JSON string, so json columns carry the raw value instead.
- `serial`, `bigserial` and `smallserial` are not types a column definition list accepts: they map to `integer`,
  `bigint`, `smallint`.
- `jsonb_to_recordset` reads a JSON string through the target type's input function, so the driver text of a
  numeric, bigint, timestamp, date or array (`{1,2.5}`) arrives exactly as a bound parameter would.
- JSON cannot hold `NaN` or `Infinity`; Postgres' `real`/`double` input accepts the strings `NaN`, `Infinity`,
  `-Infinity`, so non-finite numbers travel as those strings.
- `UPDATE ... FROM` with two source rows for one target updates it once with an arbitrary row: duplicate keys must be
  refused up front.
- Row count: node-postgres fills `rowCount`; PGlite answers `affectedRows` (not in `QueryableResult`).
- The target must not be aliased: drizzle renders a column in `where` as `"table"."column"`, which resolves only
  against the table's own name.
- `countStatements` (db/testing) counts statements on a PGlite handle; the count tests run there.
