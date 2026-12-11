---
change_id: quality-review-report-pr-token
status: in_progress
---

# Plan: the report pull request runs the app's checks

Input: change.md. Complexity: small (one workflow job, docs, one repository test file).

## Phase 1: optional pull request token

Files: `tests/repo/quality-review-workflow.test.ts` first (red): the workflow declares the optional secret
`PULL_REQUEST_TOKEN`; the `deliver` job's checkout and `GH_TOKEN` use `secrets.PULL_REQUEST_TOKEN || github.token`;
the token appears in no other job; without the token the deliver step writes a `::warning::` and a pull request body
note naming "Re-run all jobs". Then `.github/workflows/quality-review.yml`, the two examples (commented secret line),
README (Adoption step, secret row, Triage step), CHANGELOG `## Unreleased`.
Evidence: the test fails before the workflow edit and passes after; `actionlint` on the workflow; typecheck, lint,
language gate.

## Progress

- [x] Phase 1: optional pull request token (27429a7; new tests red before, 16 of 16 after; actionlint clean; tests/repo 1012 passed)
- [x] Implementation review
