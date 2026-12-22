# Research: deploy-report-read-only-role

## Findings
- Report branch of `deploy.sh`: arguments become `--set key=value`, stdin (at most 1 MiB) goes to
  `compose exec -T --env PGOPTIONS=-c default_transaction_read_only=on postgres psql ... --single-transaction
  --username "$REPORT_ROLE" --dbname "$DATABASE_NAME" --file -`.
- `REPORT_ROLE` is `{{reportRole}}`: the `reportRole` init answer, else the app's DATABASE_URL role of a kept compose
  file, else `softure_app` (`src/init/generate.ts` `getReportRole`). That role holds INSERT/UPDATE/DELETE
  (`templates/docker/prod/initdb/01-roles.sql.tmpl`).
- `default_transaction_read_only` is a user-settable setting, so a file can change it; only privileges hold.
- psql treats a backslash outside quotes as a meta-command, which runs in the postgres container. A report file has
  no use for one: the variables arrive with `--set` and are used as `:'key'`, which needs no backslash.
- The postgres image trusts local socket connections, so `compose exec postgres psql --username <role>` connects as any
  existing role; a LOGIN role without a password cannot connect over TCP with password authentication.
- The cluster superuser is `POSTGRES_USER` of `.env.prod` (else `postgres`), as the compose-exec backup already uses.
- Supported Postgres majors are 13 to 18 (`src/init/image-pins.ts`); `pg_read_all_data` exists only from 14, so
  per-schema grants (`GRANT SELECT ON ALL TABLES IN SCHEMA`) work on all of them.
- Tests: `tools/deploy/tests/server-files.test.ts` runs the rendered deploy.sh with a docker stub (report suite issue
  #247); `tests/db-cli.test.ts` uses a real Postgres from `SOFTURE_TEST_POSTGRES_URL` (CI service postgres:16).

## Options
1. Dedicated read-only role kept up to date by deploy.sh before each report, plus refusing backslashes (chosen):
   works on every existing server without a manual step, privileges enforce read-only.
2. Role created in `initdb/01-roles.sql`: runs only on an empty data folder, so existing servers would need a manual
   step; new tables would need default privileges per creating role.
3. psql from a throwaway container over the compose network: needs a password for the report role and a network
   name; does not by itself stop writes.
