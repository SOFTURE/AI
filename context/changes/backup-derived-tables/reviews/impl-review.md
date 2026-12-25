# Implementation review: backup-derived-tables

Verdict: approve.

- Acceptance: an app with the jobs module gets backups without `jobs.derived_results` / `jobs.result_readers` rows and
  no deploy.json edit: the manifest declares them (b51bd56), `migrate` marks them (f471a44), every dump path reads the
  marks (deploy.sh both access modes, `softure-backup run`), proven by `db-cli.test.ts` (pg_restore listing has the
  table and its comment, no TABLE DATA) and the deploy.sh stub tests (pg_dump line, `--exclude-derived`).
- Verify step: `verify-backup` compares only `derived-tables --less=<verify tables>` of the restored copy; a list
  left empty skips the comparison (tested).
- bash 3.2: no associative arrays; the empty-array expansion in `run_on_snapshot` is guarded
  (`${flags[@]+"${flags[@]}"}`), needed now that `derived-tables` passes no stdin flag.
- Failure paths: a failed lookup stops the backup (deploy.sh compose-exec, `backup --exclude-derived`) or records
  `dump_failed` (`softure-backup run`); a failed `COMMENT` is `db.derived_mark_failed` after the migrations applied.
- Upgrade note in the deploy CHANGELOG: the first backup on a database without marks still holds the rows.
- Release: core, db, deploy, backup, jobs all changed; core 0.2.13 and db/jobs changes of other issues are bumped or
  pending on master, so the release follows the coordinator's release rules after the merge.
