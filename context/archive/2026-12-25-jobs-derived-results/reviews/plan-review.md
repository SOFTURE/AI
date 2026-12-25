# Plan review: jobs-derived-results

Reviewed: plan.md (draft, 2026-12-25), against change.md, research.md and issue #2047.

## Verdict
Approved, with the condition already in the plan: re-check the seam against #2046 as merged before Phase 1.

## Checks
- Covers every rule of the issue: never fails or delays a request (read failure = miss, deferred writes, `warn`,
  `flush`), one statement per read and write, undecodable = miss and overwritten, derived data (no privacy export,
  backup exclusion named), memory-only without a store (`build: null` → no store), `onMiss` once per state and process,
  reader marks with a capped recent list, only state-argument results stored (the seam only gets parts of a state).
- The owner isolation is a primary-key column named in every read, so another owner's row cannot answer.
- Node-only code is kept out of `softure.workers`; the repo guard enforces it.
- Migration: forward only, rollback in its header, additive to the `jobs` schema; manifest `tables` and `module.json`
  move together (module test).
- Every phase starts with failing tests; evidence is the test suite, no manual items.

## Findings
- F1 (minor, taken): `markResultReader` must never throw at a request either; the plan says failures go to `warn`.
- F2 (minor, taken): the `onMiss` set must be bounded, or a long-lived process grows it per state; 10 000 is in the plan.
- F3 (note): the deploy/backup manifest declaration is filed as its own issue, named in the PR.
