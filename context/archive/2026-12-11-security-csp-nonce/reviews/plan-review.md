# Plan review: security-csp-nonce

Verdict: approve.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Warning | Writing Next's internal override fields couples the piece to Next internals. | Accepted: a test compares them with `NextResponse.next({ request })` on the installed Next, so a change fails CI. |
| 2 | Warning | `x-middleware-override-headers` drops every header not listed; listing only the new ones would strip cookies and auth from the forwarded request. | Accepted: when no list exists, the whole incoming header set is listed plus the new ones; an existing list is extended. |
| 3 | Warning | A report endpoint anyone can call can flood the log. | Accepted: rate-limit bucket required, body capped (default 16 KiB), fields truncated before `onViolation`. |
| 4 | Suggestion | `report-to` without `Reporting-Endpoints` is ignored by the browser. | Accepted: `apply` sets `Reporting-Endpoints` whenever `reportUri` is set. |
| 5 | Suggestion | A nonce on a cached static page would be reused. | Documented: Next renders a page with a nonce dynamically; README says so. |
