# Plan: crawler-robots-unreachable-not-cached

## Approach
One phase, tests first.

## Phases
### Phase 1: unreachable not cached, oversized disallows, optional check
- Tests first:
  - `units.test.ts`: a 503 robots.txt is read again on the next check; 6000 Disallow lines -> disallow all.
  - `crawl.test.ts`: a robots.txt that answers 503 twice and then 200 lets the task finish `done` after its retries.
- `http-fetcher.ts`: no cache entry for `unreachable`; `check` optional. `robots.ts`: over the cap -> `DISALLOW_ALL`.
  `handler.ts`: `check` or `isAllowed`.
- README, CHANGELOG 0.1.6, version 0.1.6.
- Done when: the crawler tests, typecheck and lint pass.

## Progress
- [ ] Phase 1: unreachable not cached, oversized disallows, optional check
