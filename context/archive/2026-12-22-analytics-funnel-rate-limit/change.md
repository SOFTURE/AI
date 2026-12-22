---
change_id: analytics-funnel-rate-limit
title: "analytics: the public funnel endpoint is rate-limited per step"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-wwunp5
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
The public funnel endpoint (beacon and pixel) writes one counter row per accepted request and has no rate
limit, while the repository's rules require one on every public endpoint. A client that loops over the
endpoint can inflate the counts without bound and keep the database busy with one write per request.

## Context
- `modules/analytics/src/server/endpoint.ts`: `countStep` calls `recordFunnelStepQuietly` for every request
  that passes the first-party check; the header comment says the missing limit is on purpose, because a
  per-address limit would store every visitor's address and the module promises to store none.
- `@softure-ai/security`'s limiter is keyed per client and stores its counters in the database: it would
  add a write per request and a stored identifier, both of which this module avoids.

## Scope
- `funnel.rateLimit` option: `{ perMinute }` (default 600) or `false`; a token bucket per step held in
  memory per process, keyed by no visitor data.
- Requests over the limit get the same answer as a counted one and count nothing.
- README (option table, the "noise filter" note), endpoint header comment, CHANGELOG, tests.
- Out of scope: a shared (cross-process) limiter; per-address limits.

## Decisions (auto)
- Per step, in memory: no visitor data stored, nothing written for a rejected request, bounded memory (at
  most 32 steps per config).
- Over the limit the endpoint answers as for a counted request (204 or the pixel), like every other input
  it ignores: no oracle for a scanner, no 4xx noise in access logs.
- Default 600 a minute per step and process: far above a small app's real traffic, low enough that a
  flood adds at most ten rows' worth of writes a second per step.
- Minor version (0.4.0): a new option with a default that changes behaviour under a flood; no package
  depends on analytics.

## Notes
- Security finding from the package review (issue 1876), fixed with the version bump in the same pull request.
