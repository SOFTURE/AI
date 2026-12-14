# Plan review: observability-page-timings

Verdict: approve.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Warning | React StrictMode starts the reporter twice in development: the hard load would be counted twice. | Accepted: the hard load is reported once per document (module flag); tested. |
| 2 | Warning | A navigation by `router.push` from a button has no link click. | Accepted: `markNavigation(pathname)` lets the app start one; documented. |
| 3 | Suggestion | `requestAnimationFrame` stops in a hidden tab, so a screen changed while hidden never settles. | Accepted: the settle wait ends at its timeout and records nothing; a hidden screen has no paint to measure. |
| 4 | Suggestion | Series count. | Bounded: routes × 2 × 4 label sets, 18 buckets; documented under the README section. |
