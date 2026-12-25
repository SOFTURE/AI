# Research: backup-derived-tables

## Where backups are taken
- `deploy.sh` `back_up_database` (deploy and `maintain`): `access=host` runs `softure-deploy backup` (pg_dump with
  libpq env, `--exclude-table-data` from deploy.json); `access=compose-exec` runs `pg_dump` in the postgres service.
  At that point the script has deploy.json and the database, not the app image's modules (the new image's
  `softure-migrations` folder is copied after the backup, and `maintain` never copies it).
- `maintain`'s verify-backup restores the dump into a throwaway database and compares the counts of
  `verify-tables` (rowCountTables less excludeTableData) with the counts taken right before the dump: a derived table
  listed there would fail (its rows are not in the dump).
- `softure-backup run` dumps over BACKUP_DATABASE_URL (it also writes `backup.runs` over it); `softure-backup verify`
  restores the newest copy and checks the listed tables exist and reports their counts.

## Options
1. A generated list in deploy.json: still a file the app must regenerate when a module adds a derived table; the
   issue's acceptance asks for no deploy.json edit.
2. Read the modules' manifests at dump time: neither the tools image nor the Cloudflare host's runner has them.
3. The database describes itself: the migrator (`@softure-ai/db`, which has every enabled module's manifest and runs
   on every deploy before the app starts) marks each derived table with the comment `softure:derived`
   (`COMMENT ON TABLE`) and clears the mark from a module table that is no longer derived. Every dump path looks the
   marked tables up in the database it dumps (one catalog query) and adds them to its exclusions. `pg_dump` keeps the
   comment with the definition, so a restored copy carries the marks too, and verification reads them there.

Option 3 chosen: one declaration (the manifest), no file to keep in sync, works for every dump path. The adopt
schema comparison ignores comments (`introspect.ts` header), so marks never break `--adopt`. No module migration
uses `COMMENT ON TABLE` today (grep), so no comment is overwritten.

## Packages
- core: `derivedTables` (optional, subset of `tables`, no repeats) on the manifest schema; docs/02 §3.
- db: the mark step at the end of `migrate` (after `app.after`), problem `db.derived_mark_failed`; the marker
  constant exported.
- deploy: `listDerivedTables(client)` + `buildDerivedTablesQuery()`; `softure-deploy backup` adds the marked tables
  itself; new `softure-deploy derived-tables` (live lookup, `--print-query`/`--stdin` for compose-exec) used by
  deploy.sh to exclude the rows in compose-exec mode and to drop the tables from verify-tables.
- backup: `run` looks up the marked tables over BACKUP_DATABASE_URL and excludes them; `verify` drops the marked
  tables of the restored copy from the counted list.
- jobs: `derivedTables: ["derived_results", "result_readers"]` once #2047 is on master.
