---
change_id: observability-page-timings-body-cap
reviewed: 2026-12-22
verdict: approved
---

# Plan review: observability-page-timings-body-cap

| # | Severity | Finding | Decision |
|---|---|---|---|
| 1 | Warning | Decoding chunk by chunk could split a multi-byte character. | Taken: bytes are collected and decoded once. |
| 2 | Check | The 401 check still runs before any read; the 413 by header stays as a fast path. | No change. |
