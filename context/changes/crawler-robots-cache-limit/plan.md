# Plan: crawler-robots-cache-limit

## Approach
One phase, test first: with `maxEntries: 2`, checking three origins drops the first, so checking it again reads its
robots.txt again.

## Phases
### Phase 1: bounded robots.txt cache
- Test first (`modules/crawler/tests/units.test.ts`): a fixture server reached as `a.test`, `b.test`, `c.test`, then
  `a.test` again; expect four robots.txt reads.
- `http-fetcher.ts`: `RobotsCheckerOptions.maxEntries`, `storeEntry` drops expired entries and the oldest at the
  limit; export the options type; README line; CHANGELOG 0.1.3; version 0.1.3.
- Done when: the crawler tests, typecheck and lint pass.

## Progress
- [ ] Phase 1: bounded robots.txt cache
