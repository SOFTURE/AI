# Plan review: pwa-kept-screen-refresh

Verdict: approve.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Warning | A refresh re-renders the screen with a new `renderedAt`; if the server answered from a cache the same stamp could come back and loop. | Accepted: the clock remembers refreshed renders, one refresh per render. |
| 2 | Warning | A copy shown while the tab is hidden (a prefetch, a restored tab) would refresh in the background for nothing. | Accepted: hidden asks nothing and waits for `visibilitychange` to visible. |
| 3 | Suggestion | The first render seen may itself be an old copy (the kept page of the service worker), inflating the gap. | Accepted as is: `useKeptPageRefresh` refreshes that document, and the fresh render lowers the gap; documented. |
