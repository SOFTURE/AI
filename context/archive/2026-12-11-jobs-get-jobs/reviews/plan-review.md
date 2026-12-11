# Plan review: jobs-get-jobs

Verdict: approve.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Warning | An unbounded id list could become a huge `IN` list. | Accepted: at most 500 ids, a `RangeError` beyond; test (b). |
| 2 | Suggestion | Keys could differ from the input for ids with leading zeros. | Rejected: `parseJobId` refuses leading zeros, so a valid input id is the canonical one. |
