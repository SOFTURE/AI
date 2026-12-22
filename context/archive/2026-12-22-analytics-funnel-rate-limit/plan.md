# Plan: analytics-funnel-rate-limit

## Approach
One phase, test first: a token bucket per step (capacity and refill from `funnel.rateLimit.perMinute`),
held in a `WeakMap` keyed by the config, consumed in `countStep` after the step is known and before the
count is recorded.

## Phases
### Phase 1: the per-step limit
- Tests first (`tests/rate-limit.test.ts`): with `perMinute: 3`, four beacons on one step count 3 and all
  answer 204; another step keeps its own allowance; a pixel over the limit still gets the GIF; after the
  clock moves 20 s one more counts; `rateLimit: false` counts every request; an ignored request (bad step)
  does not use the allowance; the default is 600; option bounds are refused.
- `options.ts` (schema), `endpoint.ts` (limiter, header comment), README, CHANGELOG 0.4.0, version.
- Done when: analytics tests, typecheck and lint pass.

## Progress
- [x] Phase 1: the per-step limit (509fdc3; analytics tests 192/192, typecheck, ESLint and the language gate green locally)
