# Plan: deploy-report-read-only-role

## Approach
- deploy.sh report: refuse (exit 2) a file holding a backslash, before anything reaches Postgres.
- Before reading, run a fixed SQL block (heredoc in deploy.sh) as the cluster superuser in the postgres service, with
  the role name in `PGOPTIONS=-c softure.report_role=<role>`: create the role (LOGIN, no password) when missing, grant
  CONNECT, and per non-system schema USAGE plus SELECT on all tables and sequences; then fail when the role is a
  superuser or has CREATEROLE/CREATEDB/REPLICATION/BYPASSRLS, belongs to a server-file or program role, or may
  INSERT/UPDATE/DELETE/TRUNCATE any table. A failure ends the report with exit 1 and nothing read.
- The report psql runs as that role, keeping the read-only session setting and the single transaction.
- `REPORT_ROLE` defaults to `softure_report`; the `reportRole` answer (`--report-role`) still names it. The init
  warning about a compose file without a DATABASE_URL role goes, since the report no longer reads as the app's role.
- Header comment, README, CLI usage, CHANGELOG (behaviour note for apps that set `--report-role` to their app role),
  e2e app regenerated.

## Decisions (auto)
- D1 Option 1 of research: works on servers that exist today, no manual step, enforced by privileges.
- D2 Refuse every backslash rather than parse psql's quoting in bash: simple and complete; a report can write
  `chr(10)` or a character class instead. The message says why.
- D3 Per-schema grants on every report rather than `pg_read_all_data`: Postgres 13 is still supported, and grants on
  each run cover tables created since the last report.
- D4 Keep the `reportRole` answer (no API break): it now names the read-only role; a role that can write is refused
  with a message naming it.
- D5 Patch release: the CLI's API is unchanged; the generated deploy.sh changes.

## Phases
1. **Tests first**: server-files report suite expects the role step, the report as `softure_report`, a refused
   backslash file and a failed role step; generate/init tests expect the new default; a real-Postgres test runs the
   role SQL from the rendered deploy.sh and shows a file that tries to switch the transaction to read-write and
   insert fails and leaves 0 rows, and that an app role with write grants is refused. Red before the fix.
2. **Fix**: template, generator, init warning, README, usage, CHANGELOG, e2e app.

## Done when
- New tests red before, green after; deploy suite, typecheck, lint (language gate) and build green; CI green;
  released on npm.

## Progress
