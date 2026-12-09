# Plan review: pwa-instant-reopen

Verdict: proceed with two fixes applied to the plan.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Warning | Reading `<app>-device` with `caches.open` creates it in every browser tab. | Accepted: `caches.has` first (test pins that a tab has no device cache). |
| 2 | Warning | An extra origin named `device` would collide with the worker's own cache. | Accepted: refused when resolved (test). |
| 3 | Suggestion | `useKeptPageRefresh` with an inline `refresh` would restart its watcher on every render. | Accepted: the latest `refresh` is read through a ref; the effect depends on the render time only (test). |
