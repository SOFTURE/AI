---
change_id: observability-span-error-label
reviewed: 2026-12-22
verdict: approved
---

# Plan review: observability-span-error-label

| # | Severity | Finding | Decision |
|---|---|---|---|
| 1 | Warning | Applying the label to query spans would replace their SQLSTATE with a withheld-text label. | Taken: the pg scope is skipped. |
| 2 | Check | Reading the mode at span start follows `configureLogging` calls made after `startObservability`. | No change. |
