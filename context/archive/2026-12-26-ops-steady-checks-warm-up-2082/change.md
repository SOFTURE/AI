---
change_id: ops-steady-checks-warm-up-2082
title: "ops: steady health checks run until the first pass, and a start gate warms a fresh server (issue #2082)"
status: archived
roadmap_item: null
issue: 2082
branch: claude/project-thread-k814ud
created: 2026-12-26
updated: 2026-12-26
archived_at: 2026-12-26
---

## Intent
1. `GET /api/health` stops repeating checks that cannot change while a process runs: `ops({ steady: [...] })` names
   checks (module ids or app check names) that run on every probe until the first `200` of the process and are
   skipped after it. `database` (`select 1`) and every check not listed keep running on every probe.
2. A start gate: `runWarmUp(...)` in `@softure-ai/ops/server` waits for the fresh server to accept connections,
   requests each path of the app's plan once, never rejects and logs one line `server.warmed_up`; while it runs
   `isWarmingUp()` is true and the health route answers `503 {"status":"starting"}` without touching the database.
3. The deploy README says the app image's `--start-period` must exceed the warm-up's total limit. Closes #2082.

## Context
- Issue #2082 (`enhancement`, `pkg: ops`), on ops 0.2.7 and Next.js 16.4.5 standalone. An adopting app saw 20 SQL
  statements per probe with eight modules, and a first request per page of 0.6 to 1.5 s after each release.
- Related: #2073 (deploy 0.7.29, health check `start_interval` 2 s, interval 30 s).

## Constraints
- Patch release (0.2.8): auth, billing, mcp-access, privacy and waitlist depend on ops `^0.2.0`.
- `./server` stays Workers-safe (declared in `softure.workers`): no `node:` imports.
- Default behaviour unchanged: without `steady` and without `runWarmUp` every probe runs every check.
- Which pages an app warms and how it signs in stays in the app (out of scope in the issue).

## Notes
- `frame` skipped: the issue states the problem, the measurements and the proposal.
