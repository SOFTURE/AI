# Plan: observability-query-rows-stage-spans

## Approach
- `pg-queries.ts`: `countReturnedRows(result)` (rows of a result or a list of results; `rows.length`, else
  `rowCount`, else nothing) and a `responseHook` in `PG_CONFIG` that sets `db.response.returned_rows`.
- `src/stage.ts`, exported from the root entry: `traceStage(name, run)` (async) and `traceStageSync(name, run)`.
  The span is active while `run` runs, named `name`, from tracer `@softure-ai/observability/stage`, with
  `stage.outcome` = `ok` | `refused` (a `{ ok: false }` result) | `error` | `control_flow` (a Next.js redirect,
  not-found or dynamic bailout, rethrown as is); `stage.items` = the length of an array result or of the `value` of a
  `{ ok: true, value: [...] }` result; an error sets `error.type` (its class) and an error status without the
  message, and is rethrown.

## Decisions (auto)
- D1 `rows.length` before `rowCount`: the attribute is "returned" rows; an `UPDATE` without `RETURNING` returns none,
  though `rowCount` counts the rows it changed. The issue proposed `rowCount` first; this follows the convention.
- D2 The helper sits in the root entry, not `/node`: it needs only the API, and pages import it without the SDK.
- D3 No name prefix parameter: the span name is the app's; the tracer scope tells stage spans apart. Keeps the API
  to two functions.
- D4 Minor release 0.9.0 only if no workspace package depends on observability with a range that excludes it;
  otherwise patch.

## Phases
1. **Row count, test first**: the fake server sends rows for a statement that asks for them (simple and extended
   protocol); `tests/pg.test.ts` checks `db.response.returned_rows` (3 rows, 0 rows, an `UPDATE` with none);
   `tests/pg-queries.test.ts` checks `countReturnedRows` (rows, `rowCount` fallback, list of results, nothing).
   Red before the hook, green after.
2. **Stage spans, test first** (`tests/stage.test.ts`): name, scope, attributes, nesting of a child span, refused
   results, errors by class only (no message anywhere on the span), Next.js redirect and not-found as control flow,
   the sync variant, and a run without a provider.
3. README ("Database queries", new "Stages of a request"), CHANGELOG.

## Done when
- New tests red before and green after; observability suite, typecheck, lint (with the language gate), build and CI
  green; released on npm.

## Progress
- [x] Phase 1: row count (68da15a). `tests/pg.test.ts` new test red before the hook (`db.response.returned_rows`
  undefined), green after; `countReturnedRows` 5 unit tests.
- [x] Phase 2 and 3: stage spans, README, CHANGELOG (dc3af30). `tests/stage.test.ts` 14 tests, red before
  `src/stage.ts` existed, green after.
- [x] Release bump: observability 0.8.15 (patch: `modules/backup` asks `^0.8.2`, so 0.9.0 would leave its range).
- Gates: `npm run typecheck` exit 0; ESLint on the changed files clean, language gate in the hooks; observability
  suite 25 files, 363 tests passed.
