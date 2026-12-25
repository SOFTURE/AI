---
change_id: jobs-derived-results
title: "jobs: a persisted store for derived results, addressed by owner, build and state, refreshed by a job on a miss (issue #2047)"
status: archived
roadmap_item: null
issue: 2047
branch: claude/project-thread-cm9aop
created: 2026-12-25
updated: 2026-12-25
archived_at: 2026-12-25
---

## Intent
An app that caches expensive results derived from stored data (a projection, a report, a plan) keeps them across
restarts and deploys: a database table holds one row per part of one state, addressed by owner, build fingerprint and
state key, and plugs into the second-level store seam of core's keyed result cache (#2046). A miss can enqueue a job
that computes the parts ahead; a nightly job and every start warm the owners read in the last days. The store never
fails or delays a request. Closes #2047.

## Context
- Issue #2047 (`enhancement`, `pkg: db`, `pkg: jobs`, author a member): an adopting app built this behind its result
  cache; the first page after a restart went from 1.7–3.0 s to 0.14–0.37 s.
- Depends on #2046 (`contentHash` and `createStateCache` with a `store` seam in `@softure-ai/core`), carried in its own
  thread. Implementation starts after it merges; the store implements that seam as merged.

## Constraints
- A failed read is a miss; writes run after the caller returned; failures are logged as `warn` with the error's kind,
  never thrown at the request. `flush()` waits for pending writes.
- One statement per `read` and per `write`.
- An undecodable value is a miss and is overwritten.
- The rows are derived data: the module does not export them for privacy and names them for backup exclusion.
- Node only (`node:v8`, `node:zlib`): a separate export that the Workers build does not list.
- Additive: no change to existing jobs APIs; migration moves forward only.

## Notes
- `frame` skipped: the issue states the problem, the mechanism, the measurements and what stays in the app.
