# Plan: deploy-report-role-write-check

## Approach
- Extend the refusal in `REPORT_ROLE_SQL`: any `pg_auth_members` row with the role as member; table privileges
  INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER (and MAINTAIN from Postgres 17, behind a CASE on
  `server_version_num`); `has_any_column_privilege` for INSERT, UPDATE, REFERENCES; `has_sequence_privilege` for
  USAGE, UPDATE.
- README: the guarantee is that the app's tables and sequences cannot change; temporary tables and large objects of
  the session, and SECURITY DEFINER functions, are named as what read-only does not cover.
- CHANGELOG `## Unreleased` → 0.7.20, version bump, workflows' CLI defaults, e2e app.

## Decisions (auto)
- D1 Option 1 of research.
- D2 Leave CREATE on schemas out (Postgres 13/14 grant it to PUBLIC on `public`); the README says a report may create
  objects of its own but never change the app's.
- D3 One patch release (0.7.20) for this change and deploy-report-argument-backslash; auto-release is dispatched by
  the combined release run, not here.

## Phases
1. **Tests first**: `report-role.test.ts` refuses a role with NOINHERIT membership of the app role, a column UPDATE
   grant, TRIGGER, REFERENCES, and UPDATE on a sequence. Red before the fix.
2. **Fix**: template, e2e app, README, CHANGELOG, bump.

## Done when
- New tests red before, green after on a real Postgres; deploy suite, typecheck, lint, shellcheck green; CI green.

## Progress
- [x] Phase 1: tests first (925441f). Red before the fix: 6 real-Postgres tests (NOINHERIT membership, column UPDATE,
  TRIGGER, REFERENCES, sequence UPDATE, sequence USAGE).
- [x] Phase 2: template, e2e app, README, CHANGELOG, deploy 0.7.20 with the workflows' CLI defaults (76012ae);
  `image-pins --check`: every pin matches.
- Gates: `npm run typecheck` exit 0; `npm run lint:language` exit 0; shellcheck of the e2e deploy.sh exit 0;
  `npx vitest run tools/deploy tests/repo/deploy-workflows.test.ts tests/repo/deploy-cloudflare-action.test.ts` with a
  local Postgres 16: 60 files, 1410 passed.
