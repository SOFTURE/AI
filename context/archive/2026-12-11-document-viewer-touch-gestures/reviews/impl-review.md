# Implementation review: document-viewer-touch-gestures

Verdict: approve.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Suggestion | Image width moved from a percentage to pixels of the fitted width; an app that read `style.width` as a percentage would see pixels. | Accepted and written in the CHANGELOG. |
| 2 | Suggestion | Glide uses `performance.now` and `requestAnimationFrame`; both are present in every supported browser and stubbed in tests. | Accepted as is. |

Verified: theme-notion suite green, typecheck, ESLint, language gate; a real Chromium phone e2e in an adopting app.
