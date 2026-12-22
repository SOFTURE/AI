---
change_id: observability-outgoing-query-redaction
reviewed: 2026-12-22
verdict: approved
---

# Plan review: observability-outgoing-query-redaction

| # | Severity | Finding | Decision |
|---|---|---|---|
| 1 | Warning | Hooks per instrumentation would miss another client instrumentation an app adds. | Taken: the processor handles every `CLIENT` span. |
| 2 | Check | Without trace export nothing leaves the process, so the processor's absence there is fine. | No change. |
