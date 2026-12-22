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
- [x] Phase 1: tests first (e6a38e9). Red before the fix: 3 real-Postgres tests (an unmarked role with a password;
  adoption of a clean `softure_report`; `lo_compat_privileges = ye`).
- [x] Phase 2: template, e2e app, README, CHANGELOG, deploy 0.7.25 with the workflows' CLI defaults (9c0de56);
  the password refusal sits after the write checks, so the app's own role is still refused as one that can change
  data; `image-pins --check`: every pin matches.
- Gates: `npm run typecheck` exit 0; `npm run lint:language` exit 0; shellcheck of the e2e deploy.sh exit 0;
  `npx vitest run tools/deploy tests/repo/deploy-workflows.test.ts tests/repo/deploy-cloudflare-action.test.ts` with a
  local Postgres 16: 60 files, 1434 passed.
