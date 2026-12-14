# Plan review: observability-pg-query-spans

Verdict: approve.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Warning | Series: two histograms per route and method add about 30 series per route. | Accepted: the query count uses 8 buckets; an app with 15 routes adds about 400 series; documented under "Series". |
| 2 | Warning | A root span that never ends would keep its entry. | Covered: 1,000 open entries at most, the oldest dropped, tested. |
| 3 | Suggestion | Scrubbing by regular expressions can miss a nested construct. | Accepted: one left-to-right tokenizer; an unterminated literal is replaced up to the end, tested. |
| 4 | Suggestion | Query spans that end after the root span (a streamed Suspense read) are not summed. | Accepted and documented: they still appear in the trace. |
