# Plan: db-write-batch-2098

## Approach
New `src/write-batch.ts`, exported from `@softure-ai/db`:
`writeBatch(database, table, { key, set, rows, where?, batchSize? }): Promise<number>`.
- `key`: the property name (or names) of the column(s) that match a row; `set`: the property names written. Both are
  keys of the table's columns, so `rows` is typed as `Pick` of the table's insert model.
- Per batch (default 500 rows) one statement:
  `update <table> set "c" = v."c", ... from jsonb_to_recordset($1::jsonb) as v("k" type, "c" type, ...)
   where <table>."k" = v."k" [and (<where>)]`.
- Each value goes through the column's `mapToDriverValue` (json/jsonb: the raw value; bigint driver values as
  text; non-finite numbers as `NaN`/`Infinity` text); anything else that is not JSON-safe is refused with the column
  named. Empty `rows` sends nothing and answers 0. Answers the summed `rowCount` (`affectedRows` on PGlite).
- Refused before any statement: unknown key/set name, empty `set`, a column in both `key` and `set`, a row missing a
  key value, duplicate keys, a `batchSize` that is not a positive integer.
- README section beside `readBatch`; CHANGELOG entry under a new `## 0.1.24` together with the version bump
  (`npm run release:version -- db patch`), released by dispatching auto-release packages=db after the merge.

## Decisions (auto)
- D1 Columns are named by property (`"score"`), not passed as column objects: the rows' type follows from the names.
- D2 Batches are not wrapped in a transaction: the caller passes a transaction when batches must land together
  (documented), matching `readBatch`, which takes any `Queryable`.
- D3 Duplicate keys throw rather than pick a row silently.
- D4 Version bump in the same PR (no other open db issue); the thread dispatches the release after the merge.

## Phase 1
- Red first: `tests/write-batch.test.ts` on both drivers (PGlite, and Postgres when `SOFTURE_TEST_POSTGRES_URL` is
  set): every supported type (uuid, text, jsonb, real[], numeric, bigint, timestamptz, date, boolean, null) equals what
  a per-row `update` stores; `where` skips rows; composite key; empty rows send nothing; refusals. On PGlite,
  `countStatements` gives 1 for one row, 1 for one full batch, 2 for one batch plus one.
- Implement, export, README, CHANGELOG, version bump.
- Done when: db tests (both drivers), typecheck, lint (incl. language gate), db build green.

## Risks and rollback
- A JSON parameter of a very large batch is large; `batchSize` bounds it. Rollback: revert the PR.

## Progress
