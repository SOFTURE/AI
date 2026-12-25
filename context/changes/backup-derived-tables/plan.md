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

## Decisions (auto, during implementation)
- D6 `softure-deploy backup` excludes the marked tables only with `--exclude-derived` (deploy.sh passes it): the
  command's existing callers and tests keep their behaviour, and a manual run opts in.
- D7 `softure-backup verify` is unchanged: it checks that the listed tables exist in the restored copy and reports
  their counts; derived tables keep their definitions, so they still exist. The count comparison the issue names is
  `deploy.sh`'s verify-backup, which now skips the marked tables.
- D8 backup keeps its `@softure-ai/deploy` range: its CLI is a self-contained bundle (#1971), so the new
  `listDerivedTables` ships inside it.

## Progress
- [x] Phase 1 (a2586f9): core `derivedTables` (subset, no repeats), docs/02, CHANGELOG. Red first: 3 new tests failed.
- [x] Phase 2 (f471a44): db `markDerivedTables` at the end of `migrate`, `db.derived_mark_failed`,
  `DERIVED_TABLE_COMMENT`; tests on PGlite and Postgres 16 (red first: 2 failed). db suite 361 passed.
- [x] Phase 3 (1181c19): deploy `derived-tables` command, `backup --exclude-derived`, deploy.sh (compose-exec
  exclusions, host `--exclude-derived`, verify-backup compares the unmarked tables), e2e app regenerated, README,
  CHANGELOG. The library helpers' tests were written with the code, not before it. deploy suite 1061 passed with
  Postgres (db-cli 40 passed).
- [x] Phase 4 (8a7750d, 09e9a2a): `softure-backup run` reads the marks over BACKUP_DATABASE_URL; repository test that
  db and deploy hold the same comment string.
- [x] Phase 5 (b51bd56, after #2047 merged as PR #2063): jobs declares `derivedTables`; module test ties it to
  `DERIVED_RESULT_TABLES`; README and CHANGELOG drop the deploy.json advice.
- Gates: `npm run typecheck` and `npm run lint` (ESLint + language gate) clean.
