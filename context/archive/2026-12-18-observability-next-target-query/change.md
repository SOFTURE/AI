---
change_id: observability-next-target-query
title: "observability: Next.js server spans drop the query string from http.target (issue #1833)"
status: archived
roadmap_item: null
issue: 1833
branch: claude/project-thread-u1lg9w
created: 2026-12-18
updated: 2026-12-18
archived_at: 2026-12-18
---

## Intent
No query string of a Next.js request reaches the trace store: Next.js's own server span (`BaseServer.handleRequest`)
ends with `http.target` cut to its path and `url.query=REDACTED`, as the `node:http` spans already do.

## Context
- Issue #1833 (bug), found by an adopting app's per-screen trace check: its own place names appeared in `http.target`
  of RSC navigations (`/?country=XX&place=...&_rsc=...`).
- `StableHttpAttributesProcessor` (`foundation/observability/src/node/stable-http-attributes.ts`) copies the path to
  `url.path` but keeps `http.target` as it is. An app cannot add its own processor: `registerObservability` takes
  none, and the sdk-trace 3.x provider takes none after it is built.

## Scope
- In: rewrite `http.target` and set `url.query=REDACTED` on server spans when they end; tests; README; CHANGELOG;
  release.
- Out: span names (Next.js names them by method and route, never by the URL); client spans; other attributes.

## Notes
- frame skipped: the issue names the gap, the cause and the wanted shape.

## Done
- A Next.js server span ends with `http.target` cut to its path and `url.query=REDACTED` when the request had a
  query, with `traces.stableHttpAttributes` on or off; no query value reaches the trace store.
- Released as `@softure-ai/observability` 0.8.16.
