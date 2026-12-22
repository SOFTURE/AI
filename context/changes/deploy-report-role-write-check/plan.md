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
