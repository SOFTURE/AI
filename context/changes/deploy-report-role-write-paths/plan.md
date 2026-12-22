# Plan: deploy-report-role-write-paths

## Approach
- In `REPORT_ROLE_SQL`, right after the role's OID is read: `ALTER ROLE %I PASSWORD NULL`; for each
  `pg_db_role_setting` row of the role `ALTER ROLE %I [IN DATABASE %I] RESET ALL`; `lo_unlink` every large object the
  role owns. Refuse `lo_compat_privileges = on` with its own message. On 15+ read parameter grants through EXECUTE.
- Add to the "can change data" check: large object UPDATE for the role or PUBLIC, parameter grants, USAGE on a
  foreign server or wrapper, a user mapping for the role or PUBLIC.
- README (role step clears password, settings and its large objects; new refusals), CHANGELOG 0.7.23, version bump,
  workflows' CLI defaults, e2e app.

## Decisions (auto)
- D1 Option 1 of research (clean up, then refuse).
- D2 Patch 0.7.23; publishing is left to the combined release run.

## Phases
1. **Tests first** (`report-role.test.ts`, real Postgres): refused for large object UPDATE (role, PUBLIC),
   `lo_compat_privileges` on, a parameter grant (role, PUBLIC), foreign server USAGE, wrapper USAGE, a PUBLIC user
   mapping; a large object made by a report is removed and the next report runs; password and role settings are
   cleared. Red before the fix.
2. **Fix**: template, e2e app, README, CHANGELOG, bump.

## Done when
- New tests red before, green after on a real Postgres; deploy suite, typecheck, lint, shellcheck green; CI green.

## Progress
- [x] Phase 1: tests first (76a2533). Red before the fix: 10 real-Postgres tests (large object UPDATE for the role and
  for PUBLIC, foreign server, wrapper, PUBLIC user mapping, parameter grant to the role and to PUBLIC,
  `lo_compat_privileges` on, a report's large object, password and role settings).
- [x] Phase 2: template, e2e app, README, CHANGELOG, deploy 0.7.23 with the workflows' CLI defaults (7393177);
  `image-pins --check`: every pin matches.
- Gates: `npm run typecheck` exit 0; `npm run lint:language` exit 0; shellcheck of the e2e deploy.sh exit 0;
  `npx vitest run tools/deploy tests/repo/deploy-workflows.test.ts tests/repo/deploy-cloudflare-action.test.ts` with a
  local Postgres 16: 60 files, 1428 passed.
