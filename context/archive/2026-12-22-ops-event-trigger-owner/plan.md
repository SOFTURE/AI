# Plan: ops-event-trigger-owner

## Approach
One phase, test first against a real Postgres.

## Phases
### Phase 1: keep event trigger functions with the superuser
- Test first (`modules/ops/tests/existing-database.test.ts`, skipped without SOFTURE_TEST_POSTGRES_URL or psql): a
  database with a module schema, `01-roles.sql` then `existing-database.sql` with `SOFTURE_APP_SCHEMAS=drizzle`;
  the module schema and table go to the migrator; the event trigger function stays with the superuser; no event
  trigger function is owned by a non-superuser; the migrator's CREATE OR REPLACE of the function fails.
- `existing-database.sql`: `AND p.prorettype <> 'pg_catalog.event_trigger'::regtype` in the routine query; header line.
- CHANGELOG under Unreleased.
- Done when: the ops tests pass with a local Postgres, typecheck and lint pass.

## Progress
- [x] Phase 1: keep event trigger functions with the superuser (bd4f42f; ops tests 104/104 with a local Postgres 16, typecheck and lint green)
