---
change_id: observability-span-error-label
reviewed: 2026-12-22
verdict: approved
---

# Implementation review: observability-span-error-label

| # | Severity | Finding | Decision |
|---|---|---|---|
| 1 | Check | `OK`/`UNSET` statuses pass through; only `ERROR` is rewritten. | No change. |
| 2 | Check | All observability tests (378) and typecheck green. | No change. |
