# Plan: analytics-funnel-rate-limit-log

## Approach
One phase, test first: the bucket records when it last logged; a drop logs when it never did or a minute
has passed.

## Phases
### Phase 1: the drop log
- Tests first (`tests/rate-limit.test.ts`): `perMinute: 1`, two beacons -> exactly one warning naming the
  step; a third -> still one; another step dropped -> its own line; a minute later a drop -> a second line;
  requests within the limit log nothing.
- `endpoint.ts`, README, CHANGELOG 0.4.1, version in package.json, module.json, src/index.ts, lockfile.
- Done when: analytics tests, typecheck and lint pass.

## Progress
- [x] Phase 1: the drop log (fa8f284; analytics tests 194/194, typecheck, ESLint and the language gate green locally)
