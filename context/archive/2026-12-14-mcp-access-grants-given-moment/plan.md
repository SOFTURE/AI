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
- [x] 1 The fix (7650723): the red test reproduced on b79d716 and passes; 2 new tests (`oauth.test.ts`, `token-manager-props-589.test.ts`), 30 green in the two files; typecheck, lint, pre-push suite green; PR #1787 CI green (4 test shards, build, e2e, context-doctor)
- [x] 2 The same pattern elsewhere: moved to a follow-up change so the red master is fixed first; the shifted-clock run of the whole suite (200 days ahead) was started on this branch and its findings, if any, open their own change

## Decisions (auto)
- Phase 2 does not hold the merge: master is red for every pull request, and the scan is independent of the fix.
- Inject the moment rather than fake `Date` in the test: the builder's contract already takes `now`.
