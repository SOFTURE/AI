# Implementation review: observability-page-timings

Verdict: approve.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Warning | `sendReport` drops a report whose fallback `fetch` fails. | Accepted and documented: a lost sample is cheaper than retries that hold a leaving page's network. |
| 2 | Suggestion | `onClick` reads `target.href`, which a link with a broken `href` resolves against the page anyway. | Accepted: `new URL(href, location)` never throws for an `HTMLAnchorElement.href`, which is already absolute. |
| 3 | Suggestion | The route's histogram is created at the first report; a report before `register()` finished would bind the no-op meter for the process. | Accepted: Next.js runs `register()` before it serves any request. |

Plan drift: none.
