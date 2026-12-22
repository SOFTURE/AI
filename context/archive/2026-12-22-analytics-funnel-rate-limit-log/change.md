---
change_id: analytics-funnel-rate-limit-log
title: "analytics: the funnel rate limit says when it starts dropping counts"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-wwunp5
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
The funnel endpoint's rate limit (0.4.0) keeps one bucket per step. Under a flood or a real spike over the
limit, every beacon of that step, real ones included, is dropped with the normal answer and nothing tells
the operator. The drop must be visible in the logs, and the README must say that counts during a flood are
lost for everyone.

## Context
- `modules/analytics/src/server/endpoint.ts`: `takeAllowance` returns false when the step's bucket is empty;
  `countStep` then answers as counted. Nothing is logged.
- The module logs other quiet failures with `console.error` and the `@softure-ai/analytics:` prefix.

## Scope
- Log one line per step at most once a minute while its requests are dropped, naming the step and the
  limit; nothing about the visitor.
- README note on the limit; CHANGELOG; patch version.
- Out of scope: per-visitor fairness, a shared limiter.

## Decisions (auto)
- At most one line per step per minute (the bucket's own period): a sustained flood alternates between one
  allowed and many dropped requests, so a line per transition would flood the log itself.
- `console.warn`: a dropped count is expected behaviour under load, not a failure of the app.
- Patch version (0.4.1): a log line and docs, no API change.

## Notes
- research skipped: the change extends `takeAllowance` from `2026-12-22-analytics-funnel-rate-limit`,
  whose research covers the endpoint.
