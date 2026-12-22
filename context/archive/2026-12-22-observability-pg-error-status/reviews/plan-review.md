---
change_id: observability-pg-error-status
reviewed: 2026-12-22
verdict: approved
---

# Plan review: observability-pg-error-status

| # | Severity | Finding | Decision |
|---|---|---|---|
| 1 | Warning | Parsing the code out of the exception text trusts its shape. | Taken: only a five-character `[0-9A-Z]` code is accepted, else `UNKNOWN`; the message never echoes other text. |
| 2 | Check | The test covers both protocols (with and without bound values). | No change. |
