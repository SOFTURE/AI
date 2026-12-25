---
change_id: db-statement-counter
title: "db/testing + testing: one SQL statement counter for the test database and for a pg process (issue #2050)"
status: archived
roadmap_item: null
issue: 2050
branch: claude/project-thread-5839b1
created: 2026-12-25
updated: 2026-12-25
archived_at: 2026-12-25
---

## Intent
The packages count the SQL statements a piece of code sends, so an app can assert a statement budget in a unit suite
(a count is the same on every machine, a duration is not). `@softure-ai/db/testing` records the statements sent
through a PGlite test database, those inside transactions included; `@softure-ai/testing/pg` counts the statements of
a node-postgres process, in the process itself and, through a `node --import` preload, in a spawned server read over
IPC. Closes #2050.

## Context
- Issue #2050 (`enhancement`, `pkg: db`, `pkg: testing`): an adopting app wrote the counter three times and found
  that counting on a pool wrapper misses a transaction's statements (13 vs 23-24 for the same save), and that a
  counter on the wrong object counts zero and passes every ceiling.
- #2051 (benchmark runner in `@softure-ai/testing`, its own thread) builds on the pg counter and the preload.

## Constraints
- A handle without a client throws instead of counting zero; wrappers are restored after a throw.
- `pg` stays an optional peer of `@softure-ai/testing`, resolved only when a counter is installed; declarations never
  name `pg`.
- No behaviour change for code that does not call the new functions.

## Notes
- `frame` skipped: the issue states the problem, the proposed API and the tests it needs.
