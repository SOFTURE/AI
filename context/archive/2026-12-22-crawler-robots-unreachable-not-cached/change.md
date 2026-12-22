---
change_id: crawler-robots-unreachable-not-cached
title: "crawler: an unreachable robots.txt is read again on every retry; an oversized one disallows all"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-t0086d
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
A review (#1876) found a regression from 0.1.5: the `unreachable` verdict is cached for 5 minutes, while a task's
transient retries come every minute or so and read the cache, so a short robots.txt outage spends all of a task's
retries on two real reads and ends the task `failed`. Also, the 5000-rule cap drops rules past the cap, Disallow rules
included, and the new `RobotsChecker.check` member breaks an app's own checker at the type level.

## Context
- `http-fetcher.ts`: `createRobotsChecker` caches an `unreachable` entry for `min(cacheSeconds, 300)`.
- `handler.ts`: `unreachable` -> `retryTransient` (the source's `transientDelaySeconds`, `transientRetries`).
- `robots.ts`: `parseRobots` keeps the first `ROBOTS_MAX_RULES` rules.

## Scope
- An unreachable robots.txt is not cached: every check reads it again (concurrent checks still share one read).
- A robots.txt with more rules than the cap for the crawler is read as "disallow all".
- `RobotsChecker.check` is optional; without it the handler uses `isAllowed`.
- Tests; README, CHANGELOG; patch 0.1.6.

## Decisions (auto)
- No cache for `unreachable` (rather than one tied to the source's delay): the checker does not know the source, and
  each retry is already spaced by the source's delay.
- Over the cap: disallow all, the strict reading; a real site's rules for one crawler stay far below 5000.

## Notes
- research skipped: the finding names the lines; the code is this thread's own change from the previous round.
- frame skipped: concrete findings with concrete fixes.
