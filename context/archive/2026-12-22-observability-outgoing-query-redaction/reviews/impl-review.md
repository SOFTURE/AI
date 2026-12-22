---
change_id: observability-outgoing-query-redaction
reviewed: 2026-12-22
verdict: approved
---

# Implementation review: observability-outgoing-query-redaction

| # | Severity | Finding | Decision |
|---|---|---|---|
| 1 | Check | `url.query` set by undici to a partly redacted query is replaced by `REDACTED`. | No change. |
| 2 | Check | Server-span handling and `copyStableNames` unchanged; stable-http-attributes and start tests green. | No change. |
