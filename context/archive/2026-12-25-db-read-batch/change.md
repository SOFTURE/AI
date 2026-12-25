---
change_id: db-read-batch
title: "db: readBatch (several selects in one statement) and a per-render request scope (issue #2049)"
status: archived
roadmap_item: null
issue: 2049
branch: claude/project-thread-qy7q9f
created: 2026-12-25
updated: 2026-12-25
archived_at: 2026-12-25
---

## Intent
`@softure-ai/db` offers two generic read helpers an adopting app wrote for itself:
- `readBatch(database, { a: batchPart(fields, query), … })` runs several independent drizzle selects as one
  statement (`json_agg` subqueries): one round trip, one MVCC snapshot, rows decoded with drizzle's own decoders and
  typed by each part's query.
- `findRequestScope()` returns one `Map` per server render (React `cache`), and `null` outside a render.

Closes #2049.

## Context
- Issue #2049 (`enhancement`, `pkg: db`), with the reference implementation and the tests the package needs.
- Measured in the adopting app: 36 → 6 statements per page; the gain is round trips waiting for a pooled connection.

## Constraints
- `@softure-ai/db` stays free of React for every existing entry: the request scope lives in its own subpath, with
  `react` as an optional peer.
- Works on node-postgres and PGlite, inside a transaction too.
- No change for existing callers; minor release (no package pins a range that a minor would break).

## Notes
- `frame` skipped: the issue states the problem, the measurement, the API and the tests.
