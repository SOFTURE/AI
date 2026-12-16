# Implementation review: crawler-package

Verdict: approve.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Warning | A fetch that ends because the worker took the job back (shutdown, lost lease) was counted as a transient failure on the task, though jobs records nothing for that attempt. | Fixed: the handler returns before touching the task when its signal is aborted. |
| 2 | Warning | A `refresh` while the task's job is running joins that job, so the refresh is absorbed by the fetch already under way. | Accepted: the running fetch is the fresh one; README states that a pending task joins its live job. |
| 3 | Suggestion | The Playwright fetcher has no SSRF guard. | Accepted and documented (README §12): the browser gets only URLs of the source's own site; the HTTP fetcher is guarded. |
| 4 | Suggestion | `crawler.sources.paused_until` duplicates the jobs pause. | Kept: it records the crawler's own block pause for the panel; the panel reads the live pause from jobs. |

Evidence: `npx vitest run modules/crawler` 35 tests (the Chromium test ran with `PLAYWRIGHT_CHROMIUM_PATH`), `npm run
typecheck`, ESLint, the language gate, `npm run build` and `tests/repo` (all but `deploy-workflows.test.ts`, which needs
`ssh-keygen`) green locally; pre-commit hooks green on dd4a5b8.
