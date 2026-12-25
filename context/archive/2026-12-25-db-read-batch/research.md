# Research: db-read-batch

## Package today
- `foundation/db` exports `Queryable` (`PgDatabase<QueryableResultHKT>`, `src/client.ts`); `execute()` resolves to
  `{ rows }` on both drivers, and a transaction is a `Queryable` too. No React dependency anywhere; the package has
  entries `.`, `./request` (Workers), `./next-config`, `./testing`, `./testing/global-setup`, `./cli`.
- Tests run every driver case on PGlite, and on Postgres when `SOFTURE_TEST_POSTGRES_URL` is set (CI sets it;
  `tests/support/drivers.ts`).

## readBatch: what the JSON path changes
- `row_to_json` writes numbers as JSON numbers. A `numeric` or `bigint` value past 2^53 (or with more digits than a
  double holds) loses precision in `JSON.parse`, while a plain select hands drizzle the exact text. Timestamps come
  as ISO with `T` (`2026-12-25T20:10:28.123456+00:00`), dates as text; a `mode: "string"` timestamp column would
  therefore return a different string than a plain select (`2026-12-25 20:10:28.123456+00`).
- Fix: a projection between the part and `row_to_json` casts to `text` every column whose type the drivers hand to
  drizzle as text anyway (numeric/decimal, bigint/bigserial, timestamp, date, time, interval). The decoder then sees
  exactly what a plain select would give it. Booleans, integers, floats, text, uuid, json/jsonb stay JSON values,
  which match the driver's parsed values. SQL expressions are not cast (their type is unknown); the caller casts in
  SQL when it needs to.
- Order: an ordered subquery feeding `json_agg` keeps its order in Postgres (documented behaviour: "supplying the
  input values from a sorted subquery will usually work"); a plain projection on top does not reorder.
- Columns addressed by position (`as t(c0, c1, …)`), so same-named columns from two tables can meet in one part.
- drizzle `Column` decoders: `column.mapFromDriverValue`; `sql`…`.mapWith()` puts its decoder on `SQL.decoder`
  (pass-through by default); `SQL.Aliased` wraps an `SQL`.

## findRequestScope
- React 19 `cache` (react-server build) memoizes per render through `ReactSharedInternals.A`; without a render, and
  in the default (client) build, it calls straight through. So "two calls return the same map" is the test for
  "inside a render".
- Measured here: with `node --conditions=react-server`, React 19.3.1 and the RSC renderer Next ships
  (`next/dist/compiled/react-server-dom-webpack/server.node`), a `cache`d getter returns the same map twice inside a
  render and two maps outside. That is the real-render test, run in a child process (the react-server condition
  cannot be switched per Vitest file).
- `@softure-ai/auth` keeps the request's user with `cache` the same way (`modules/auth/src/next/current-user.ts`).
