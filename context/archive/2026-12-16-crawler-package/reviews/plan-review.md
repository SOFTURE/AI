# Plan review: crawler-package

Verdict: approve.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Warning | Default text markers such as `captcha` match pages that only load a reCAPTCHA script. | Accepted: markers are matched against the page's visible text (scripts, styles and tags stripped), not the raw HTML; an app can replace the defaults per source. |
| 2 | Warning | A transient failure that never ends would loop forever if it never spent an attempt. | Accepted: the task counts transient failures up to `transientRetries`; past it a transient failure counts as a failure, and the job's own `maxAttempts` is the backstop. |
| 3 | Warning | A URL can be longer than a btree index row allows. | Accepted: uniqueness on `(source, md5(url))`. |
| 4 | Suggestion | The crawler fetches URLs that come from other pages; a private address must not be reachable. | Accepted: the HTTP fetcher is `fetchGuardedPage` (SSRF guard on every redirect); tests open loopback only through the fetcher's seam. |
| 5 | Suggestion | Playwright must stay optional for apps that only fetch over HTTP. | Accepted: `/browser` imports `playwright` lazily and it is an optional peer. |
