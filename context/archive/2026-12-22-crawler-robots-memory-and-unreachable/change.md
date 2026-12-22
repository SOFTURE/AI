---
change_id: crawler-robots-memory-and-unreachable
title: "crawler: robots.txt cache bounded in memory, unreachable robots.txt retried, one read per origin"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-t0086d
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
A review (#1876) found three gaps in the robots.txt handling of the HTTP fetcher:
- The cache is bounded by entries (1000), not by memory: one robots.txt of 512 KB parses into tens of thousands of
  rules, so the cache can grow to gigabytes.
- A robots.txt that cannot be reached (a 5xx status, a timeout, a network failure) is read as "allow all". RFC 9309
  §2.3.1.4 says a crawler must then assume a complete disallow.
- Two tasks of the same origin that start together each read robots.txt.
And the comment on 401/403 says the RFC asks for "disallow all"; the RFC lets a crawler fetch on any 4xx, so the
stricter choice is the crawler's own.

## Context
- `modules/crawler/src/server/http-fetcher.ts`: `createRobotsChecker` (cache, `load`); `robots.ts`: `parseRobots`.
- `handler.ts`: a disallowed URL ends the task `unavailable` (`crawler.robots_disallowed`); a transient failure is
  tried again after the source's delay (`retryTransient`).

## Scope
- `parseRobots` keeps at most 5000 rules.
- The cache has a memory budget (`maxCacheBytes`, default 32 MiB, estimated from the stored rules) beside
  `maxEntries`; the oldest entries go first.
- An unreachable robots.txt gives the verdict `unreachable`, kept for at most 5 minutes; `RobotsChecker.check`
  returns `allowed`, `disallowed` or `unreachable`, and `isAllowed` is false for `unreachable`. The handler treats
  `unreachable` as a transient failure (`crawler.robots_unreachable`), so the task is tried again, not ended.
- Concurrent checks of one origin share one robots.txt read.
- The 401/403 comment says the stricter reading is the crawler's choice.
- Tests for each; README and CHANGELOG; patch release 0.1.5.

## Decisions (auto)
- 5000 rules: far above real sites' robots.txt, far below what a hostile 512 KB file yields.
- An unreachable robots.txt retries the task (transient, counted by `transientRetries`) instead of ending it
  `unavailable`: the site's rules are unknown, not a refusal.
- 401/403 stays "disallow all" (stricter than the RFC); only the comment changes.
- Patch: `check` and `crawler.robots_unreachable` are additions; `isAllowed` keeps its meaning for reachable files.

## Notes
- research skipped: the finding names the lines; the checker, parser and handler were read before the plan.
- frame skipped: concrete findings with concrete fixes.
