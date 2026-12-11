---
change_id: db-pglite-0-6-peer
status: archived
---

# Plan: db's optional PGlite peer admits 0.6

Input: change.md, research.md. Complexity: trivial.

## Phase 1: peer range, tests on 0.6.3, docs

1. Red test `foundation/db/tests/peer-ranges.test.ts`: the PGlite peer admits a 0.5 and a 0.6 version and the
   installed version (a small caret-range check, no new dependency). Fails on `^0.5.0`.
2. `package.json` peer `^0.5.0 || ^0.6.0`, devDependency `^0.6.3`; `npm install --package-lock-only` moves the root
   copy to 0.6.3, and the lockfile diff is checked to hold only that.
3. README: the range in the drivers table and a line on the PostgreSQL 19 data directory for `pglite://<dir>`.
   CHANGELOG: `## Unreleased` entry.

Evidence: the new test red then green; the db package's whole test suite on 0.6.3; typecheck, lint (with the
language gate), build.

## Progress

- [x] Phase 1: peer range, tests on 0.6.3, docs (ee23d3c; peer-ranges.test.ts 3 of 6 red on `^0.5.0`, green after; db suite on 0.6.3: 262 passed, 5 skipped; typecheck, lint:language, full build green)
- [x] Implementation review
