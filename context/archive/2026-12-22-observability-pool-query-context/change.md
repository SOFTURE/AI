---
change_id: observability-pool-query-context
title: "observability: a pooled query's span stays in its caller's trace when the pool is busy"
status: archived
roadmap_item: null
issue: 1933
branch: claude/project-thread-215pit
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
Issue #1933. With `ignoreConnectSpans: true`, `@opentelemetry/instrumentation-pg` does not bind the caller's context to
the callback of `Pool.prototype.connect`. `Pool.query()` takes its client through that callback; when every client is
busy, the callback runs from another caller's `release()`, in that caller's context, so the query span becomes a child
of another request's span. A query span must always be a child of the span that called `pool.query()`, with or
without a free client, and still without connect spans.

## Notes
- Framing skipped: the issue names the defect, the place in the instrumentation and the expected outcome.

## Decisions (auto)
- The pool connect patch of the one shared `PgInstrumentation` is wrapped so the callback is bound to the caller's
  context before the instrumentation's own patch runs. It stays inside the instrumentation's wrap and unwrap, so
  disable, re-enable and a second start keep one wrapper.
- Connect spans stay off.
- Released in 0.8.20 with the other observability fix (bump in PR #1930); the entry moved under `## 0.8.20` when master was merged in.
