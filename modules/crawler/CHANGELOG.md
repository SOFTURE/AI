# Changelog

Newest first. Each version lists what changed for an app that uses the module. When an app has run a version in
production, the version gets a line `verified in: <app>@<commit>` ([docs/05](../../docs/05-adoption-playbook.md),
"Definition of done").

## Unreleased

- **The Playwright fetcher reaches public addresses only:** every connection of the browser (the page, each redirect
  hop, subresources, WebSockets) goes through a local guarded proxy that refuses loopback, private and link-local
  addresses and ports outside the new `allowedPorts` option (default 80 and 443), and connects only to the address
  it checked. A refused page, also after a redirect, is `crawler.invalid_url` (not retried); WebRTC stays on the
  proxy. Before, a `fetcher: "browser"` source could load any http(s) URL. Tests that drive a fixture server on
  loopback pass a seam: `createPlaywrightFetcher(options, loopbackHttpSeam)`.

## 0.1.6

- **An unreachable robots.txt is read again on every retry (#1876):** 0.1.5 kept the `unreachable` verdict for up to
  5 minutes, so a short outage could use up a task's transient retries without new reads and end it `failed`. It is
  no longer kept (checks that start together still share one read).
- A robots.txt with more than 5000 rules for the crawler is read as "disallow all" instead of keeping only the first
  5000, which could drop a Disallow.
- `RobotsChecker.check` is optional: an app's own checker with only `isAllowed` keeps working.

## 0.1.5

- **robots.txt checks bounded and stricter (#1876):** one robots.txt keeps at most 5000 rules, and the cache has a
  memory budget (`createRobotsChecker` `maxCacheBytes`, default 32 MiB) beside its 1000 sites. A robots.txt that
  answers 5xx or cannot be reached is no longer read as "allow all": the page is not fetched and the task is tried
  again later as a transient failure (`crawler.robots_unreachable`), with the verdict kept for at most 5 minutes.
  Checks of one site that start together share one robots.txt read. `RobotsChecker` gains `check` (`allowed`,
  `disallowed`, `unreachable`).

## 0.1.4

- **A re-parse leaves a task that changed meanwhile (#1876):** `reparseSource` stores its verdict only on a task that
  is still `done` or `unavailable` and unchanged since it was read, so a refresh queued by `enqueueCrawl` while the
  parser ran keeps its `pending` task. Such a task is counted in the report's new `skipped` field.

## 0.1.3

- **The robots.txt cache has a size limit (#1876):** the worker keeps at most 1000 sites' robots.txt in memory and
  drops the oldest first; an expired entry is dropped when a new one is stored. `createRobotsChecker` takes
  `maxEntries` (default 1000).

## 0.1.2

- **A failed re-parse clears the last error (#1876):** `reparseSource` stores `lastError: null` on a task whose
  re-parse fails, as a fresh crawl's parse error does, instead of keeping an earlier code such as the parser's
  `unavailable` reason.

## 0.1.1

- **The hourly cap is the jobs queue's (#1814):** `crawlerJobQueues` hands `maxPerHour` to the source queue's
  `rateLimit` (`max` per rolling hour, beside the pacing gap), and the handler no longer counts fetches itself. A source
  at its cap is held back at the claim: its tasks stay pending, no queue pause; the code `crawler.hourly_limit` is gone
  (0.1.0 was never published). The cap now counts runs (claims of the source's queue), not only
  fetches that gave a page: a robots.txt refusal or a transient failure spends its share too.
  - Migrate: needs `@softure-ai/jobs` 0.1.22 and its migration 0012.

## 0.1.0

- First version (#1798): sources with their own pacing, hourly cap, concurrency and markers (`defineCrawlSources`),
  one jobs queue per source (`crawlerJobQueues`), the worker's handlers (`createCrawlerJobHandlers`): a block pauses
  only its source with a growing pause, a gone or private page ends `unavailable`, a transient failure is tried again
  without counting; gzipped snapshots in files with dedupe and expiry, `reparseSource`, `enqueueCrawl`, the guarded
  HTTP fetcher with robots.txt, the Playwright fetcher (`/browser`), the admin page (`CrawlerPage`), `/testing`.
