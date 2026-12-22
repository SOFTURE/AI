---
change_id: observability-stack-edge-cases
reviewed: 2026-12-22
verdict: approved
---

# Plan review: observability-stack-edge-cases

| # | Severity | Finding | Decision |
|---|---|---|---|
| 1 | Check | The test must read the stack before cutting the message, or V8 formats it with the new message. | Taken. |
