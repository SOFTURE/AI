---
change_id: db-join-turn-reads-2093
title: "db: a request database that joins the selects of one turn into one statement (issue #2093)"
status: archived
roadmap_item: null
issue: 2093
branch: claude/project-thread-o5p17n
created: 2026-12-26
updated: 2026-12-26
archived_at: 2026-12-26
---

## Intent
An app on `@softure-ai/db` can turn on, per request, a database whose selects asked in the same turn of the event loop
travel as one statement, with no reader rewritten: each caller still gets the rows (and the errors) its own statement
gives. Off by default. Closes #2093.

## Context
- Issue #2093 (`enhancement`, `pkg: db`), from an adopting app that runs its own copy (about 300 lines) and measured
  17-41 statements per panel page falling to 5-13. It complements `readBatch` (#2049, db 0.1.20), which needs each
  reader rewritten as a batch part.
- Drizzle's node-postgres session calls `client.query(config, params)` with `rowMode: "array"` and its own
  `types.getTypeParser`; a transaction takes its own client through `pool.connect()`.
- #2088 (one statement at a time per pooled connection) runs in parallel in another thread and wraps `client.query` on
  the pool's `acquire`; this change wraps only `pool.query`, so the two compose.

## Constraints
- Patch release (16 workspace packages depend on `^0.1.15`); no new package.
- Off by default; no change for an app that does not ask for it.
- Results equal to the read alone, to the value and the row order, in both row modes, with the caller's type parsers.
- No literal in the joined text (traces stay free of values).

## Notes
- `frame` skipped: the issue measures the effect and specifies the mechanism.

## Done
- `createJoiningPool`, `createJoinedDatabase`, `createJoinedPostgresDatabase` and `withRequestDatabase({ joinReads })`
  in `@softure-ai/db`; README "Joining the reads of one turn"; CHANGELOG under `## Unreleased` (released with the next
  db version).
