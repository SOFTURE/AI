# Changelog

Newest first. Each version lists what changed for an app that uses the module. When an app has run a version in
production, the version gets a line `verified in: <app>@<commit>` ([docs/05](../../docs/05-adoption-playbook.md),
"Definition of done").

## 0.1.0

- First version (#1798): sources with their own pacing, hourly cap, concurrency and markers (`defineCrawlSources`),
  one jobs queue per source (`crawlerJobQueues`), the worker's handlers (`createCrawlerJobHandlers`): a block pauses
  only its source with a growing pause, a gone or private page ends `unavailable`, a transient failure is tried again
  without counting; gzipped snapshots in files with dedupe and expiry, `reparseSource`, `enqueueCrawl`, the guarded
  HTTP fetcher with robots.txt, the Playwright fetcher (`/browser`), the admin page (`CrawlerPage`), `/testing`.
