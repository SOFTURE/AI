---
change_id: observability-pg-error-status
reviewed: 2026-12-22
verdict: approved
---

# Implementation review: observability-pg-error-status

| # | Severity | Finding | Decision |
|---|---|---|---|
| 1 | Check | Only an `ERROR` status is rewritten; `OK`/`UNSET` pass through unchanged. | No change. |
| 2 | Check | Existing pg, start-pg and pg-queries tests stay green; the exception event is left as the instrumentation wrote it. | No change. |
