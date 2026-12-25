# Plan: backup-derived-tables

## Approach
See research option 3: the manifest declares, the migrator marks the tables with the comment `softure:derived`,
every dump and verification reads the marks from the database.

## Decisions (auto)
- D1 Marker in the database (table comment), written by the migrator on every `migrate` run, also when nothing is
  pending, so existing databases are marked on their first deploy with the new versions.
- D2 The mark step clears a stale mark (a table no longer declared derived) and skips a declared table that does
  not exist; a failed `COMMENT` (not the owner) is `db.derived_mark_failed`, after the migrations stayed applied.
- D3 The marker string lives in db (writer) and deploy (reader); a repository test keeps them equal (deploy does not
  import db at run time).
- D4 `softure-deploy backup` excludes marked tables by itself (no flag), so a manual run behaves like deploy.sh.
- D5 Release: minor for core (new manifest key) only if no dependent range breaks, else patch; patch/minor per the
  release rules for db, deploy, backup, jobs. Order: core, db, then deploy, backup, jobs.

## Phase 1: core manifest
- Test first (`foundation/core/tests/module.test.ts`): `derivedTables` accepted when a subset; refused when not in
  `tables` or repeated; `toModuleJson` keeps it.
- Schema + docs/02 §3 + CHANGELOG.

## Phase 2: db mark step
- Test first (`foundation/db/tests/`): a PGlite database with a module declaring one derived table gets the comment
  after `migrate`; a second run with the table no longer derived clears it; a declared but missing table is skipped.
- `src/migrations/derived.ts` (`DERIVED_TABLE_COMMENT`, `markDerivedTables`), wired at the end of `migrate`; README;
  CHANGELOG.

## Phase 3: deploy
- Test first: `listDerivedTables` on PGlite with a marked and an unmarked table; `derived-tables` CLI (`--print-query`,
  `--stdin` parse, live); `backup` passes marked tables to pg_dump (fake pg_dump records its args); deploy.sh
  template: compose-exec exclusions and verify-tables filtering (server-files / deploy.sh tests).
- README, CHANGELOG.

## Phase 4: backup
- Test first: `run` adds the marked tables to `--exclude-table-data` (injected lookup); `verify` skips marked tables.
- README, CHANGELOG.

## Phase 5: jobs (after #2047 merges)
- `derivedTables` in the manifest and module.json; README replaces the deploy.json line.

## Done when
typecheck, lint (incl. language gate), tests of the touched packages and tests/repo, builds green.

## Risks and rollback
- A comment on a module table that an operator set by hand is replaced for derived tables only. Rollback: revert;
  the comments are harmless metadata.

## Progress
