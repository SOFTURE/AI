# Plan: crawler-package

## Approach
- `modules/crawler` from `templates/package`: `crawler(options)` module (userAgent, robots, http, snapshots,
  panelGuard/panelRole, routes.panel `/admin/crawler`), tables `crawler.tasks` (one row per source and URL: status,
  counters, snapshot, result) and `crawler.sources` (block streak, last block reason, last success).
- `defineCrawlSources({ <name>: { fetcher, pacing, maxPerHour, concurrency, maxAttempts, transientRetries, block,
  unavailable, timeoutMs, browser, parse } })`; `crawlerJobQueues(sources)` → `jobs({ queues })`;
  `createCrawlerJobHandlers({ sources, fetchers? })` → worker handlers.
- Handler: hourly cap → robots → fetch under a hard timeout → classify (block: growing `pauseQueueLater`, task stays
  pending; unavailable: task done as `unavailable`; transient: `retryJobLater` counted by the task, not the job;
  other HTTP error: counted failure) → snapshot (gzip, `crawler-snapshot`, dedupe by source + SHA-256, expiry
  extended on reuse) → parse (`ok`, `pageUnavailable`, `pageBlocked`, an `Err` kept as `parse_error`).
- `enqueueCrawl`, `reparseSource(ctx, { sources, source, since })`, `getCrawlerOverview` (sources with queue pause and
  depth from `jobs`, last snapshots), `CrawlerPage` and `CrawlerPanel`.
- `/testing`: `createFakeBrowserFetcher`, `startFixtureServer`. `/browser`: `createPlaywrightFetcher` (persistent
  profile per source, resource blocking, scrolling helper, hard timeout).

## Phases
1. **Package skeleton, options, schema, migration, sources and queues** with unit tests (options, queues, migration).
2. **Fetchers, robots, classification, handler, snapshots, enqueue, reparse**, test-first against a local fixture
   server and a fake browser: a block pauses only its queue, unavailable vs retry, snapshot dedupe and expiry, reparse,
   the hourly cap, robots.
3. **Playwright fetcher, admin page, README, CHANGELOG, repo wiring** (build order, CI affected, lockfile): one
   Playwright test against a local page, skipped without Chromium; a panel render test.

## Done when
- The new tests pass; typecheck, lint (with the language gate), the repository tests and the pull request's CI are
  green; `npm run build` builds the package.

## Progress
- [x] 1 Skeleton, options, schema, sources and queues: `units.test.ts` (defaults, refusals, queues per source, enqueue dedup/refresh/rollback/refusals); migration applied on PGlite by every test
- [x] 2 Fetching, classification, snapshots, enqueue, reparse: `crawl.test.ts` 18 tests against a local fixture server and a fake browser (a block pauses only its queue and doubles in a row, reCAPTCHA script is not a block, parser block, 404 and private page unavailable, 503 retried without counting then counted, hard limit on a hanging fetch, guarded URL refused, robots.txt, hourly cap, snapshot dedupe and expiry, reparse with `since` and expired snapshots)
- [x] 3 Playwright fetcher, admin page, docs, wiring: `browser.test.ts` renders a local page in Chromium (scripts run, redirect followed, image blocked, profile per source), skipped without Chromium (CI sets `PLAYWRIGHT_CHROMIUM_PATH`); `panel.test.tsx`; README, CHANGELOG 0.1.0, root README, release-tags count 39; `npm run typecheck`, ESLint, language gate, `npm run build` and `tests/repo` green locally (`deploy-workflows.test.ts` needs `ssh-keygen`, absent in this container)

## Decisions (auto)
- See `change.md` → Decisions (auto).
