---
change_id: observability-pool-query-context
reviewed: 2026-12-22
verdict: approved
---

# Implementation review: observability-pool-query-context

| # | Severity | Finding | Decision |
|---|---|---|---|
| 1 | Check | The binding sits inside the instrumentation's patch, so `disable()` restores the original `connect` and a re-enable wraps once. | No change. |
| 2 | Check | A call without a callback (the promise form) passes through unchanged; its continuation already runs in the caller's context. | No change. |
| 3 | Check | The replacement is marked on the shared instance, so a second `startPgInstrumentation` does not nest it. | No change. |
| 4 | Check | Observability tests (380), typecheck, ESLint, language gate and build green. | No change. |
