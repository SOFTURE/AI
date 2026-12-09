# Implementation review: pwa-instant-reopen

Verdict: approve.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Suggestion | `keepLazyChunks` rescans the shell's scripts once per round; each script is scanned once (`scanned`), each chunk tried once (`tried`), so the loop ends. | Kept. |
| 2 | Suggestion | The instant opening returns the kept page before the network answers; the `waitUntil` that keeps the fresh page is registered before the first await. | Kept (test pins the fresh page kept behind). |

Gates: typecheck, lint, language gate, `npx vitest run modules/pwa` green.
