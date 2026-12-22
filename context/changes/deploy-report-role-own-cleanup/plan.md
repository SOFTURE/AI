# Plan: deploy-report-role-own-cleanup

## Approach
- First DO block: create the role with `COMMENT ON ROLE %I IS 'softure-deploy report role'`; when the role carries
  that comment, clear password, settings and large objects. It commits before the second block runs.
- Second DO block: `lo_compat_privileges` on in the current setting, `pg_file_settings` or a
  `pg_db_role_setting` row for (0 or this database, 0 or the role) is refused; a `pg_default_acl` row of the role gets
  its own refusal naming `ALTER DEFAULT PRIVILEGES`; the other checks and grants as today.
- Test helper sends each top-level statement of the heredoc on its own, as psql does.
- README (clean-up only on a role deploy created; NOTIFY needs no privilege), CHANGELOG 0.7.24, version bump,
  workflows' CLI defaults, e2e app.

## Decisions (auto)
- D1 Option 1 of research.
- D2 Patch 0.7.24; publishing is left to the combined release run.

## Phases
1. **Tests first** (`report-role.test.ts`, real Postgres): an existing role deploy did not create keeps its large
   object and is refused; a refused role still loses the password a report set; default privileges of the role are
   refused by name; `lo_compat_privileges` on for the database but off for the superuser is refused. Red before the
   fix.
2. **Fix**: template, e2e app, README, CHANGELOG, bump.

## Done when
- New tests red before, green after on a real Postgres; deploy suite, typecheck, lint, shellcheck green; CI green.

## Progress
- [x] Phase 1: tests first (5710a45). Red before the fix: 3 real-Postgres tests (a role deploy did not create keeps
  its large object and is refused; default privileges refused by name with the password still cleared;
  `lo_compat_privileges` on for the database, off for the superuser).
- [x] Phase 2: template, e2e app, README, CHANGELOG, deploy 0.7.24 with the workflows' CLI defaults (42a75a1);
  `image-pins --check`: every pin matches.
- Gates: `npm run typecheck` exit 0; `npm run lint:language` exit 0; shellcheck of the e2e deploy.sh exit 0;
  `npx vitest run tools/deploy tests/repo/deploy-workflows.test.ts tests/repo/deploy-cloudflare-action.test.ts` with a
  local Postgres 16: 60 files, 1431 passed.
