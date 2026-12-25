# Plan: db-read-batch

## Approach
- `src/batch.ts`: `batchPart(fields, query)`, `readBatch(database, parts)`, types `BatchField`, `BatchPart`,
  `BatchResult`; exported from `@softure-ai/db`. One statement:
  `select (select coalesce(json_agg(row_to_json(r)), '[]'::json) from (select t.c0, t.c1::text as c1 …
  from (<query>) as t(c0, c1 …)) as r) as p0, …`; rows decoded per field with drizzle's decoders, `null` never
  decoded, a string answer JSON-parsed, no parts throws.
- `src/request-scope.ts`: `findRequestScope()`; new subpath `@softure-ai/db/request-scope`; `react` (`^19.0.0`)
  becomes an optional peer.
- README section and CHANGELOG under `## Unreleased`.

## Decisions (auto)
- D1 Text cast for numeric, bigint and date/time columns (research): the JSON path must not decode differently from
  a plain select. Not in the reference; an improvement.
- D2 The request scope in its own subpath, not in `.`: the main entry must keep loading without React.
- D3 Keep the issue's names `readBatch`, `batchPart`, `findRequestScope`, so the adopting app swaps its import only.
- D4 No `server-only` import: the package does not depend on it; outside a render the scope is `null` anyway.

## Phase 1 (red test first)
- `tests/batch.test.ts` on every driver: decoders (timestamptz with microseconds, date, numeric past 2^53, bigint,
  `mapWith`), `null` never decoded, empty part `[]`, order kept with microsecond ties, same-named columns of two
  tables in one part, inside a transaction, a part awaited alone, no parts throws.
- `tests/request-scope.test.ts`: `null` in Vitest (default React build); a child `node --conditions=react-server`
  that renders with Next's RSC renderer: the same map twice inside one render, a new map in the next render, `null`
  outside.
- Done when: db suite green on PGlite and local Postgres 16, typecheck, lint (incl. language), build green.

## Risks and rollback
- The RSC test reaches into Next's compiled renderer; if a Next upgrade moves it, the test fails loudly (path in one
  place). Rollback: revert the PR.

## Progress
- [x] Phase 1 — 0d4b4fb: red first (`tests/batch.test.ts` 7 failed: no `readBatch`), then green. db suite 363 passed
  with `SOFTURE_TEST_POSTGRES_URL` on a local Postgres 16 (batch cases on PGlite and Postgres); without the text cast
  the plain-select comparison fails (numeric past 2^53, string-mode timestamp), with it it passes. Request scope:
  real RSC render in a child process (`--conditions=react-server`), the test fails when the scope always answers
  null. Repository tests 1196 passed (deploy-workflows after installing openssh-client in the container).
  typecheck, ESLint on `foundation/db`, language gate, `npm run build -w @softure-ai/db` clean.
