---
change_id: observability-pg-query-spans
title: "observability: opt-in pg query spans without values, and each request's data-read time"
status: archived
archived_at: 2026-12-14
roadmap_item: null
issue: null
branch: claude/observability-pg-spans
created: 2026-12-14
updated: 2026-12-14
---

## Intent

An adopting Next.js app cannot tell from Grafana how much of a screen's server time is spent reading its database:
the package traces requests but no query. `instrumentations: { pg: true }` turns on `@opentelemetry/instrumentation-pg`
for the `pg` driver: one client span per query under the request that made it (`SELECT reels`), with the statement
text stripped of every literal (strings, numbers, dollar-quoted text, comments) and never the bound values; queries
made outside a traced request (a worker's polling) get no span. With metrics on, each request whose server span the
process made also records its summed query time and query count by route
(`http.server.request.db.duration`, `http.server.request.db.queries`), so a dashboard shows per screen how long it
reads data, from Prometheus.

## Context

- `foundation/observability/src/node/start.ts` registers the instrumentations; `server-span-metrics.ts` already
  records `http.server.request.duration` from Next.js's server spans by route.
- `@opentelemetry/instrumentation-pg` 0.79.1 depends on `@opentelemetry/instrumentation ^0.302.0` (the package's
  line) and records the full statement text in `db.query.text`; literals inlined by an ORM's raw SQL would reach the
  trace.
- Found by an adopting app's production speed review (Tempo has no database span).

## Constraints

- Off by default: no change for an app that does not set it.
- Never a parameter value or a literal in a span; a test proves it.
- No new required dependency for apps without `pg`: the option warns once and stays off when `pg` cannot be
  resolved.

## Notes

- frame skipped: the need and the outcome are fixed by the adopting app's roadmap item; no competing framing.

## Done

- `instrumentations.pg` in `@softure-ai/observability` 0.8.12: query spans named `SELECT <table>` under the request,
  statement text without literals or values, no connect spans, none outside a traced request; with metrics,
  `http.server.request.db.duration` and `http.server.request.db.queries` by method and route. README, CHANGELOG.

- Archived 2026-12-14: ships in `@softure-ai/observability` 0.8.12.
