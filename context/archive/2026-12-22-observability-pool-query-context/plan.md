---
change_id: observability-pool-query-context
status: archived
---

# Plan: observability-pool-query-context

Input: change.md, research.md. Complexity: small.

## Phase 1: bind the pool connect callback (TDD)
Files: `foundation/observability/tests/pg.test.ts`, `foundation/observability/src/node/pg-queries.ts`.
1. Test first: a pool with `max: 1`, two concurrent `pool.query()` calls under two different request spans; each
   query span's parent is its own request's span, and no connect span is made. Red on master.
2. `startPgInstrumentation` replaces the instance's `_getPoolConnectPatch` (once, marked) with one that binds a
   callback to `context.active()` and hands it to the instrumentation's own patch.

## Phase 2: docs
CHANGELOG `## Unreleased` entry.

## Progress
- [x] Phase 1: bind the pool connect callback (7dbea7d; new test red on master: the waiting query's parent was the other request's span; green after; 380 observability tests green)
- [x] Phase 2: docs (CHANGELOG `## Unreleased`, in 7dbea7d)
