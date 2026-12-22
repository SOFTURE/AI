# Plan: crawler-robots-memory-and-unreachable

## Approach
One phase, tests first, then the checker, the parser and the handler.

## Phases
### Phase 1: bounded, RFC-conformant robots.txt checks
- Tests first:
  - `units.test.ts`: `parseRobots` of 6000 Disallow lines keeps 5000 rules; with `maxCacheBytes` that fits one entry,
    origins a, b, a read robots.txt three times; two concurrent checks of one origin read it once; a 503 robots.txt
    gives `unreachable` and `isAllowed` false, and is read again after 5 minutes.
  - `crawl.test.ts`: a task whose robots.txt answers 503 stays `pending` with `crawler.robots_unreachable`, one
    transient failure and no page fetch.
- `robots.ts`: `ROBOTS_MAX_RULES`, `UNREACHABLE`; comment on 401/403.
- `http-fetcher.ts`: `RobotsVerdict`, `check`, in-flight map, byte budget, short cache for unreachable.
- `handler.ts`: `check`; `unreachable` -> `retryTransient`. `contract.ts`: `crawler.robots_unreachable`.
- README, CHANGELOG 0.1.5, version 0.1.5.
- Done when: the crawler tests, typecheck and lint pass.

## Progress
- [x] Phase 1: bounded, RFC-conformant robots.txt checks (ebcc0b9; tests first, five red: rule cap, byte budget, shared read, 503 verdict, task retried; crawler 45 tests, typecheck, eslint and the language gate green; version 0.1.5 in package.json, module.json and the lockfile)
