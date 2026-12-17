# Plan: release-tags-count

## Approach
Compare the planned tags with the public packages counted from `readReleasePackages`, keep a lower bound.

## Decisions (auto)
- D1 Count instead of a new fixed number: a fixed number would collide again with the next parallel package.

## Phase 1: test
- Files: `tests/repo/release-tags.test.ts`.
- Done when: the test fails on c32fe65 as written (41 vs 40, CI run above) and passes with the count.

## Progress
- [x] Phase 1: red on master in CI run 49806522243 (expected 41 to be 40); `npx vitest run tests/repo/release-tags.test.ts` 6/6 after.
