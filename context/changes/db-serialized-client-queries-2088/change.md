---
change_id: db-serialized-client-queries-2088
title: "db: a pooled connection runs one statement at a time (issue #2088)"
status: archived
roadmap_item: null
issue: 2088
branch: claude/project-thread-pxsdas
created: 2026-12-26
updated: 2026-12-26
archived_at: 2026-12-26
---

## Intent
Every connection of a pool that `@softure-ai/db` builds runs one statement at a time, so an app whose reads start
several statements at once (`Promise.all`) inside `db.transaction(...)` or on a client from `pool.connect()` keeps
working on pg 9, which refuses a query on a busy client, and stops printing pg 8's deprecation. Closes #2088.

## Context
- Issue #2088 (`bug`, `pkg: db`), measured on pg 8.23.1, drizzle-orm 0.45.4, db 0.1.21: tens of thousands of
  overlapping calls per run, from transactions and dedicated connections.
- pg 8.23 warns once per process (`util.deprecate`), so the warning alone hides the scale.

## Constraints
- Statements, their number and their order on the wire stay the same; parallel reads on the pool stay parallel.
- The callback form (`pool.query` internals) and submittables (cursors, streams) pass untouched.
- Patch release (16 workspace packages depend on `^0.1.15`). #2093 also changes db: whichever merges last releases.

## Notes
- `frame` skipped: the issue measures the cause and names the fix.
