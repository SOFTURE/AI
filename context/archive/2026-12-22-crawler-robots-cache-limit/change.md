---
change_id: crawler-robots-cache-limit
title: "crawler: the robots.txt cache has a size limit"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-t0086d
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
A review (#1876) found that the robots.txt cache of the HTTP fetcher never drops an entry: an expired entry is only
replaced when the same origin is checked again, so a crawl over many sites grows the worker's memory for as long as
it runs. The cache should hold a bounded number of origins and drop expired entries.

## Context
- `modules/crawler/src/server/http-fetcher.ts`, `createRobotsChecker`: a `Map` keyed by origin and user agent, with
  `expiresAt`; nothing deletes from it.
- The README says an entry stays for `robots.cacheSeconds`.

## Scope
- `createRobotsChecker` takes `maxEntries` (default 1000); storing an entry drops expired entries, then the oldest
  ones while the cache is full.
- Test: a fake clock, `maxEntries: 2`, three origins, then the first origin again reads its robots.txt again.
- README line, CHANGELOG entry and a patch release.
- Out of scope: a crawler option for the limit (the default fits a worker; the function takes it for tests and apps
  that build their own checker).

## Decisions (auto)
- Insertion order of the `Map` is the age: a re-stored key moves to the end. A hit does not refresh the age (an entry
  expires after `cacheSeconds` anyway).
- Patch release (0.1.3): the new option is optional; nothing else changes.

## Notes
- research skipped: the finding names the lines and the fix; the cache code is twenty lines read before the plan.
- frame skipped: a concrete finding with a concrete fix.
