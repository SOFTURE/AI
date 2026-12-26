# Plan: db-join-turn-reads-2093

## Approach
New `src/turn-join.ts`:
- `createJoiningPool(pool, options?)`: a `Proxy` of a node-postgres pool whose promise-form `query` holds the
  joinable selects of one turn (`setImmediate`) and sends them as `select (select coalesce(json_agg(json_build_array(
  <cells>)), json_build_array()) from (<statement, $n shifted>) as t(c0, …)) as p0, …`. Every other member (connect,
  transactions, events, end) is the pool's own.
- `createJoinedDatabase(handle, options?)`: a drizzle database over that pool for a postgres handle; a PGlite
  handle's own database unchanged (no round trip to save).
- `withRequestDatabase({ joinReads: true })`: the request's handle carries the joined database.
- Rules as in the issue: first run of a text alone (teaches `fields`, kept per pool by text, bounded to 1,000);
  alone when the only one of its turn, when its last answer had over 400 rows, when the text holds a comment, `;`, a
  dollar quote or an escape string, is not a plain `select` (locking clause, `into`), is named, asks another row
  mode, a callback or a submittable, or its fields are not text format. 40 reads and 20,000 values per joined
  statement; rows over 100 columns nest. A failed join runs each read alone and reports it (`onJoinFailure`, default
  `console.warn` without values); a text that failed joined twice in a row while succeeding alone is no longer joined.

## Decisions (auto)
- D1 An option of the per-request database plus a factory, not a global switch: the issue asks for per-request and
  off by default; on Node the app makes one per render through its request scope (README).
- D2 `Proxy` instead of a subclass: drizzle checks `instanceof Pool`, and the pool is the app's own object.
- D3 The joined statement asks for raw text (`types` that return the string) and parses JSON itself, so a pool with
  custom parsers cannot change how the envelope reads; cells go through the caller's parsers.
- D4 Only statements starting with `select`; `with` is never joined (it may hold a data-modifying statement).
- D5 PGlite gets no joining: one in-process connection, nothing to save.
- D6 No version bump in this PR: #2088 changes db in parallel; the entry waits under `## Unreleased` and the change
  that merges last bumps and releases both.
- D7 A failed join is counted per text before any caller resumes, so the caller's next read already sees a refusal.

## Phase 1
- Red first: `tests/turn-join.test.ts` (fake pool) for the rules, parameter shifting, nesting, limits, failure
  fallback and refusal; real-Postgres cases (skipped without `SOFTURE_TEST_POSTGRES_URL`, run in CI): a matrix of
  column types read joined and alone equal in both row modes and through drizzle, row order, more than 100 columns,
  one statement for several drizzle reads, transactions untouched, `withRequestDatabase({ joinReads })`.
- Implement, export from the root and `./request` entries, README section, CHANGELOG under `## Unreleased`; the
  version bump and release go with whichever of #2088/#2093 merges last (D6).
- Done when: db suite, typecheck, lint (language gate), db build green.

## Risks and rollback
- A type whose output text differs between the wire and `concat`: covered by the type matrix; the option is off by
  default. Rollback: revert the PR.

## Progress
- [x] Phase 1 (044e345): new feature, so the tests were written with it; `tests/turn-join.test.ts` 28 cases green
  on PGlite and a real Postgres 16 (`SOFTURE_TEST_POSTGRES_URL`): a 31-column type matrix (bytea, money, arrays,
  enums, ranges, bit, json/jsonb, inet, timetz, infinity dates, NaN) equal joined and alone in both row modes and
  through drizzle, 130-column rows, one statement for several reads, transactions untouched, `joinReads`. db suite
  407 passed (1 skipped); typecheck, ESLint, language gate clean; db build green; `tests/repo` language and
  deploy-workflows green.
