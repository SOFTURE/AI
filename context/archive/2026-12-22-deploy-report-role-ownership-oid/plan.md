# Plan: deploy-report-role-ownership-oid

## Approach
- `REPORT_ROLE_SQL`: after the role exists, `SELECT oid INTO role_oid FROM pg_roles WHERE rolname = report_role`;
  replace the five ownership checks with `EXISTS (SELECT 1 FROM pg_shdepend WHERE refclassid =
  'pg_authid'::regclass AND refobjid = role_oid AND deptype = 'o')`.
- README: the role step grants USAGE on every schema, so functions there that PUBLIC may execute are callable.
- CHANGELOG 0.7.22; version bump, workflows' CLI defaults, e2e app.

## Decisions (auto)
- D1 Option 1 of research.
- D2 Patch 0.7.22; publishing is left to the combined release run.

## Phases
1. **Tests first** (`report-role.test.ts`): refused when the role owns a collation, another database, a large
   object; a mixed-case role is created, read through and refused as itself. Red before the fix.
2. **Fix**: template, e2e app, README, CHANGELOG, bump.

## Done when
- New tests red before, green after on a real Postgres; deploy suite, typecheck, lint, shellcheck green; CI green.

## Progress
- [x] Phase 1: tests first (e99c690). Red before the fix: 4 real-Postgres tests (owned collation, large object, another
  database; a mixed-case role).
- [x] Phase 2: template, e2e app, README, CHANGELOG, deploy 0.7.22 with the workflows' CLI defaults (2fa2ab0);
  `image-pins --check`: every pin matches.
- Gates: `npm run typecheck` exit 0; `npm run lint:language` exit 0; shellcheck of the e2e deploy.sh exit 0;
  `npx vitest run tools/deploy tests/repo/deploy-workflows.test.ts tests/repo/deploy-cloudflare-action.test.ts` with a
  local Postgres 16: 60 files, 1419 passed.
