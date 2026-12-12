# Implementation review: pwa-write-queue

Verdict: approve.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Warning | `getSnapshot` reads the storage on its first call (a lazy load), so it is not free of side effects. | Kept: the read happens once and only fills the cache `useSyncExternalStore` needs; creation stays free of browser access so a server render never touches `window`. |
| 2 | Suggestion | A payload is kept by reference in memory mode but cloned through JSON in device mode. | Documented: a payload is a JSON value; the app never mutates what it enqueued. |
| 3 | Suggestion | The hook ignores a changed `name` after the first render. | Documented on the option ("fixed for the hook's life"), like the install offer's `app`. |
| 4 | Suggestion | Without Web Locks two tabs can send the same entry. | Covered by the idempotency key, tested (the two-tab test fails without the lock), and listed in README §12. |

No drift from the plan; every phase is ticked with its commit and evidence. Acceptance of #1772: exactly once with two
tabs (lock test), a refused entry never re-sent on its own (test), a broken `localStorage` never throws (three tests).
