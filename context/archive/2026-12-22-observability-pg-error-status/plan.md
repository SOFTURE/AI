---
change_id: observability-pg-error-status
status: archived
---

# Plan: observability-pg-error-status

Input: change.md, research.md. Complexity: small.

## Phase 1: status without the message (TDD)
Files: `tests/fake-postgres.ts` (option `errorFor`), `tests/pg.test.ts`, `src/node/pg-queries.ts`.
1. Test first: a query with a bound value and one without fail with SQLSTATE `22P02` and a message quoting `secret`;
   both spans have status `{ ERROR, "PostgreSQL error (code: 22P02)" }` and no `secret` in status, attributes or events.
2. `keepQueryErrorStatusSafe(span)` called from `requestHook`.

## Phase 2: docs
README "Database queries", CHANGELOG `## Unreleased`.

## Progress
- [x] Phase 1: status without the message (test red on master: status carried the quoted value; green after)
- [x] Phase 2: docs (README, CHANGELOG)
