# Plan: ci-usage-limit-after-roadmap

Input: change.md

## Approach
- New weekly limit 5,700 minutes: the estimate without CU-3's saving (the owner's switch is still open) is 7,302 minus
  2,160 to 2,510, so about 4,790 to 5,140 minutes a week; 5,700 keeps about 10 % over the upper end, so the weekly
  check flags a real return to the old level but not the noise of a busy week.
- New monthly threshold 25,000 minutes: 5,700 a week times 4.35 weeks a month, rounded up (the old pair was 9,000 and
  39,000).
- `DEFAULT_LIMITS.maxMinutes` 5,700, the workflow's comments and input description follow, the tests move their
  boundary with it; `ciUsage.monthMinutes` 25,000.

## Decisions (auto)
- D1 Change the default in code, not the repository variable: a thread cannot read or write Actions variables, and
  no change ever set `CI_USAGE_MAX_MINUTES` (it is an override).
- D2 Base the limit on the estimate without CU-3: its saving waits for the owner's step, and a limit that needs it
  would raise a finding for a step nobody in the project can take.

## Phase 1: limits
- Red: `tests/repo/ci-usage-check.test.ts` expects the limit of 5700.
- Then `scripts/ci/ci-usage-check.mjs`, `.github/workflows/ci-usage-check.yml`, `context/workflow.json`.
- Done when: the test file passes, typecheck and lint (language gate) green, the pull request's ci green.

## Risks and rollback
- The first check after the merge reads a week that is partly before the savings (from 2026-12-30): it may report one
  finding above 5,700; the next weekly check is the real measurement (#2194).
- Rollback: revert the PR, or set the repository variable `CI_USAGE_MAX_MINUTES`.

## Progress
- [x] Phase 1 (d123f18): red first (the limit tests of `tests/repo/ci-usage-check.test.ts` failed against 9000), then
  `DEFAULT_LIMITS.maxMinutes` 5700, the workflow's comments and input description, `ciUsage.monthMinutes` 25000; the
  fixture week moved to 4,790 minutes (inside the new limit). Gates: the two ci-usage test files 31 passed, typecheck,
  ESLint and the language gate (pre-commit) green. The measurement after the changes: measured at the next check
  (#2194).
