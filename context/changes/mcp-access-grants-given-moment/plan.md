# Plan: mcp-access-grants-given-moment

## Approach
- `listOAuthGrants(ctx, userId, now = ctx.clock.now())`; `getTokenManagerProps` passes `at`.
- A whole-suite run with `Date` moved forward (a `--require` preload adding N days to `Date.now()` and `new Date()`)
  lists every other test that depends on the wall clock; each one found is fixed at its cause.

## Phases
1. **The fix, test-first**: the red test reproduces; new tests: `listOAuthGrants` with an explicit moment (just before
   and at the expiry, and the clock default), `getTokenManagerProps` leaves out a grant expired by its `now`.
2. **The same pattern elsewhere**: the shifted-clock run of the whole suite; fix what it finds.

## Done when
- The red test and the new tests pass; typecheck, lint, the package suite and the PR's CI are green; master CI green
  after the merge.

## Progress
- [ ] 1 The fix
- [ ] 2 The same pattern elsewhere

## Decisions (auto)
- Inject the moment rather than fake `Date` in the test: the builder's contract already takes `now`.
