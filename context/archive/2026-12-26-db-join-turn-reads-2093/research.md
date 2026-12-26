# Research: db-join-turn-reads-2093

## Findings
- `foundation/db/src/batch.ts` (`readBatch`) already proves the subquery-per-part shape on both drivers; it travels
  rows as `row_to_json`, which loses the wire text of some types. The issue's cells use `concat(col)`, which writes any
  type through its output function: the text the wire carries in text format, parsed afterwards by the caller's own
  `getTypeParser(oid, "text")`.
- Drizzle 0.45 node-postgres (`node_modules/drizzle-orm/node-postgres/session.js`): selects go through
  `client.query({ name, text, rowMode: "array", types }, params)`; `execute` without array mode uses the same call
  with no `rowMode`. `instanceof Pool` decides whether a transaction connects first, so a wrapper must keep the
  pool's prototype (a `Proxy` does).
- A pg `Result` carries `fields` (`name`, `dataTypeID`, `format`); the column list of a statement is only known after
  one run, hence the first run alone and a bounded per-pool cache by statement text.
- `json_build_array` takes at most 100 arguments (the function argument limit); Postgres takes at most 65,535 bind
  parameters per statement.
- `withRequestDatabase` (`src/request.ts`) is the package's per-request database; on Node an app keeps per-render
  state through `findRequestScope()` (`src/request-scope.ts`).
- #2088's design (issue text): an `acquire` hook that serialises `client.query` per pooled client; untouched by a
  wrapper of `pool.query`. No file overlap except `index.ts` exports, README and CHANGELOG.

## Open questions
- None blocking; the issue reports no time gain locally, only fewer statements and connections, and asks for an
  off-by-default option.
