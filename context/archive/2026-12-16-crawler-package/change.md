---
change_id: crawler-package
title: "crawler: a new package for paced per-source fetching with block detection and stored snapshots"
status: archived
roadmap_item: null
branch: claude/project-thread-y48can
created: 2026-12-16
updated: 2026-12-16
archived_at: 2026-12-16
---

## Intent
An adopting app collects public pages of businesses from several sources (maps listings, booking portals, websites,
search results). `@softure-ai/crawler` gives every source the same plumbing on top of `@softure-ai/jobs` and
`@softure-ai/files`: one paced queue per source, a block that pauses only that source, a gone page told apart from a
transient failure, a gzipped snapshot of every fetched page, and a re-parse over stored pages without fetching again.
Issue SOFTURE/AI#1798.

## Context
- The owner approved a new package (issue #1798). The adopting app's own crawler (Python) keeps a queue per source,
  backs off after a CAPTCHA and keeps raw pages for re-parsing; the package generalises that.
- `jobs` already has per-queue pacing (`rateLimit`), a breaker and `pauseQueueLater` (pause the queue, give the attempt
  back). `files` stores bytes with expiry; `security` has an SSRF-guarded page fetch (`fetchGuardedPage`).

## Scope
- New package `modules/crawler` (`@softure-ai/crawler` 0.1.0): module factory and options, `defineCrawlSources`,
  `crawlerJobQueues`, `createCrawlerJobHandlers`, `enqueueCrawl`, `reparseSource`, `getCrawlerOverview`, an HTTP
  fetcher (guarded, robots.txt), a Playwright fetcher (`/browser`, optional peer), `/testing` (fake browser, fixture
  server), an admin page (`/next`, `/ui`), migration `0001`, README, CHANGELOG.
- Out of scope: parsers of specific sites, matching the results (separate package), proxies or CAPTCHA solving.

## Decisions (auto)
- The snapshot kind is `crawler-snapshot`, not `crawler.snapshot`: `files` kinds allow no dot (`FILE_KIND_PATTERN`).
- "Retry without spending an attempt" is counted by the crawler, not by `jobs`: the task row keeps its own failure and
  transient counters, the job gets `maxAttempts = maxAttempts + transientRetries`, and the crawler fails the job once
  its own limits are used. `jobs` stays unchanged.
- "Max per hour" is enforced by the handler (fetches of the source in the last hour, from the task rows) with
  `pauseQueueLater` until the oldest one leaves the window; `rateLimit` carries `minGapMs` + jitter.
- The HTTP fetcher is `fetchGuardedPage` from `@softure-ai/security` (Node's fetch underneath), not a raw `undici`
  client: it brings the SSRF guard, the charset and the body cap.
- Snapshot dedupe is the crawler's own (same source and SHA-256 of the page, live file): it works whatever the app's
  `files({ dedupe })` is.

## Notes
- frame skipped: the problem and the package were approved by the owner in the issue.

## Done
`@softure-ai/crawler` 0.1.0: `defineCrawlSources`, `crawlerJobQueues` (one paced queue per source), `enqueueCrawl`,
`createCrawlerJobHandlers` (hourly cap, robots.txt, hard limit, block → growing pause of that source only, 404 and
markers → `unavailable`, transient → retry without counting, counted failures → `failed`), gzipped snapshots in files
(`crawler-snapshot`, dedupe by source and SHA-256, expiry extended on reuse), `reparseSource`, `getCrawlerOverview`,
`CrawlerPage` / `CrawlerPanel`, the guarded HTTP fetcher, `createPlaywrightFetcher` (`/browser`), `/testing`. Migration
`0001_create_crawler.sql`. 35 tests. Closes SOFTURE/AI#1798.
