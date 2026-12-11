# Plan review: pwa-kept-page-open-client

Verdict: approve.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Warning | An app with `Referrer-Policy: no-referrer` gets no referrer on its hard navigations, so the bug stays there. | Accepted: documented in the README as a limit; the default and the common policies send it. |
| 2 | Warning | A plain in-app link (not Next's `Link`) loses the instant answer from the kept page. | Accepted: the kept page is for opening the app; an in-app navigation behaves as in a browser tab, network first with the kept fallback. |
| 3 | Suggestion | A cross-origin referrer (a link from another site) must still count as an opening. | Taken into phase 1's tests. |
