# Plan: deploy-report-role-unmarked

## Approach
- First DO block: when the role is named `softure_report`, unmarked, has no password, no `pg_shdepend` owner entry
  and no `pg_db_role_setting` row, mark it, then clean up as for a created role.
- Second DO block: an unmarked role with a password is refused with its own message; `lo_compat_privileges` counts as
  on unless the value is `off`, `false`, `no`, `0` or a prefix Postgres accepts for them; `pg_file_settings` only where
  `applied`.
- README and CHANGELOG: the adoption step (`COMMENT ON ROLE <role> IS 'softure-deploy report role'` or
  `DROP ROLE <role>`); patch 0.7.25 with the workflows' CLI defaults and the e2e app.

## Decisions (auto)
- D1 Option 1 of research.
- D2 Patch 0.7.25; publishing is left to the combined release run.

## Phases
1. **Tests first** (`report-role.test.ts`, real Postgres): an unmarked role with a password is refused by name; a
   clean unmarked `softure_report` is marked and a password set later is cleared; `lo_compat_privileges = ye` is
   refused. Red before the fix.
2. **Fix**: template, e2e app, README, CHANGELOG, bump.

## Done when
- New tests red before, green after on a real Postgres; deploy suite, typecheck, lint, shellcheck green; CI green.

## Progress
- [ ] Phase 1: tests first.
- [ ] Phase 2: template, e2e app, README, CHANGELOG, deploy 0.7.25.
