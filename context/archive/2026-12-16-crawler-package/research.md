# Research: crawler-package

## Question
What do `jobs`, `files` and `security` already give a per-source crawler, and what must the new package add?

## Findings
- `jobs` queues take `rateLimit: { minGapMs, jitterMs? }` or `{ max, perSeconds }` (one of the two), `breaker` (pause
  after N counted failures, doubling up to a cap) and `concurrency`. A handler returns `pauseQueueLater(code, s)`
  (pause only this queue, attempt given back), `retryJobLater(code, s)` (counts an attempt), `failJob(code)` or
  `ok({ resultRef })`. A queue the config does not name is refused, so the crawler must hand the app its queue
  definitions (`files` does the same with `filesJobSchedules` / `createFilesJobHandlers`).
- `enqueueJob` takes a `dedupKey` (1 to 200 characters) that joins a live job; inside the caller's transaction.
- `files.saveFile` streams a body, `kind` must match `^[a-z][a-z0-9_-]{0,31}$` (no dot), `ttlSeconds` sets expiry;
  `findFile` / `openFile` read live files only (an expired one reads as missing); `setFileExpiry` moves the expiry.
  `files({ dedupe })` is an app-wide switch, per owner.
- `security.fetchGuardedPage(url, { timeoutMs, maxBytes, userAgent, allowedPorts })` checks every redirect against
  private addresses, decodes `content-encoding`, reports the charset and caps the body; its seam
  (`isAllowedAddress`) reaches a loopback fixture server in tests. It takes no `AbortSignal`, only `timeoutMs`.
- Module tests run on PGlite (`createTestDatabase(config.modules)` from `@softure-ai/db/testing`) with migrations from
  each module's `migrations/`; tables live in the module's schema.
- Playwright 1.66 is a root dev dependency; browser tests skip when no Chromium is found (`files/tests/chromium.ts`,
  `PLAYWRIGHT_CHROMIUM_PATH`).
- Admin pages follow `JobsPage`: a server component, `panelGuard.requireRole(panelRole)`, else `notFound()`.

## Recommendation
A `crawler` module with two tables (`tasks`, `sources`), sources defined in code (`defineCrawlSources`, since they
carry a parse function), queues `crawl.<source>` generated for `jobs({ queues })`, one handler per source queue, the
HTTP fetcher on `fetchGuardedPage` and a Playwright fetcher behind a `/browser` entry with `playwright` as an optional
peer. Block, unavailable and transient are decided by the crawler from status codes, markers and the parse result.
