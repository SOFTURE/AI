# Plan review: pwa-soft-pull-to-refresh

Verdict: proceed with two fixes applied to the plan.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Warning | `usePullToRefresh` reads `onRefresh` once on mount; a callback that changed identity per render would call a stale `refresh`. | Accepted: the returned callback is stable and reads the latest `refresh` through a ref (test pins it). |
| 2 | Warning | A promise that never settles (unmount mid-refresh, a throwing refresh) leaves the chip spinning. | Accepted: unmount resolves pending callers; a throw rejects (tests pin both). |
| 3 | Suggestion | A soft refresh does not pick up a waiting new build, which the reload did. | Kept: the update prompt (`useServiceWorkerUpdate`) owns new builds; noted in the README. |
