---
change_id: db-pglite-0-6-peer
title: "db: optional peer @electric-sql/pglite admits PGlite 0.6 (issue #1754)"
status: archived
roadmap_item: null
issue: 1754
archived_at: 2026-12-11
branch: claude/project-thread-umrj9u
created: 2026-12-11
updated: 2026-12-11
---

## Intent

`@softure-ai/db` 0.1.17 declares the optional peer `@electric-sql/pglite: ^0.5.0`, which does not admit PGlite 0.6.x.
An app that moves its own PGlite to `^0.6.3` gets `ERESOLVE` from npm. Widen the peer so both lines install, test the
package on 0.6.3, and tell apps that a `pglite://<dir>` folder created by 0.5 (PostgreSQL 18) does not open under 0.6
(PostgreSQL 19). Labels: `bug`, `pkg: db`.

## Scope

- `foundation/db/package.json`: peer `@electric-sql/pglite` `^0.5.0 || ^0.6.0`; devDependency `^0.6.3`.
- `package-lock.json`: the root PGlite copy moves from 0.6.1 to 0.6.3 (nothing else).
- `foundation/db/README.md`: the peer range and a note on the PostgreSQL 19 data directory.
- `foundation/db/CHANGELOG.md`: an Unreleased entry.
- A test in `foundation/db/tests/` that pins the peer range to the PGlite lines the package supports.

## Notes

- Research: kept short (research.md). Framing: skipped, the problem and the fix are stated in the issue with evidence.

## Decisions (auto)

- `^0.5.0 || ^0.6.0` rather than `^0.6.0`: apps still on 0.5 keep installing; the package code uses only API both
  lines share.
- The repository's own tests move to 0.6.3 (the issue names 0.6.2's `clone()` and rollback changes, which the
  template and clone path of `createTestDatabase` exercises).
- Patch release (`0.1.18`): only a peer range widens.

## Done

- `foundation/db/package.json`: optional peer `@electric-sql/pglite` `^0.5.0 || ^0.6.0`; devDependency `^0.6.3`.
- `package-lock.json`: root PGlite 0.6.1 → 0.6.3, nothing else.
- `foundation/db/tests/peer-ranges.test.ts`: pins the 0.5 and 0.6 lines, the installed version, and keeps 0.7 out.
- README (drivers table, PostgreSQL 19 data-directory note) and CHANGELOG `## Unreleased`.
- Release: `@softure-ai/db` 0.1.18 (patch).
