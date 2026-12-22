---
change_id: observability-stack-header-exact
reviewed: 2026-12-22
verdict: approved
---

# Plan review: observability-stack-header-exact

| # | Severity | Finding | Decision |
|---|---|---|---|
| 1 | Warning | Escaping every non-matching stack whole would also flatten label-mode frames. | Taken: a stack of frame lines only prints as is. |
