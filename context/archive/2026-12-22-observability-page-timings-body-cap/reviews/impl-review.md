---
change_id: observability-page-timings-body-cap
reviewed: 2026-12-22
verdict: approved
---

# Implementation review: observability-page-timings-body-cap

| # | Severity | Finding | Decision |
|---|---|---|---|
| 1 | Check | A body exactly at the cap is accepted; one byte over is 413, as before. | No change. |
| 2 | Check | A request without a body yields `""`, which fails JSON parsing and answers 400, as before. | No change. |
