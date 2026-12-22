# Research: ops-event-trigger-owner

- `recipes/initdb/01-roles.sql` creates `public.softure_keep_ledgers_read_only()` as the superuser (no SECURITY
  DEFINER: it runs as whoever issues the DDL) and binds the event trigger `softure_ledgers_read_only` to it.
- `recipes/existing-database.sql` transfers every routine outside SOFTURE_APP_SCHEMAS (default `public,drizzle`) to the
  migrator. The README's "Existing database" section lets an app list only its own schemas, so `public` can fall
  outside the list and the function then changes owner.
- `tools/deploy/templates/docker/prod/initdb/01-roles.sql.tmpl` carries the same function; deploy has no copy of
  `existing-database.sql`, so only the ops recipe changes.
- No test ran the recipes against Postgres. CI's test shards have a `postgres:16` service and
  SOFTURE_TEST_POSTGRES_URL (a superuser URL) plus the runner's psql; the recipes use psql meta-commands, so the test
  runs them through psql.
