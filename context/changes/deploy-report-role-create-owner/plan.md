# Plan: deploy-report-role-create-owner

## Approach
- `REPORT_ROLE_SQL`: before the grants, raise "the report role % may create objects in schema %; revoke CREATE there
  (for public: REVOKE CREATE ON SCHEMA public FROM PUBLIC)" for the first non-system schema the role may CREATE in; raise
  "... may create schemas in database %" for CREATE on the database; refuse ownership of any schema, relation,
  function, type or the database as "can change data".
- README report paragraph; CHANGELOG 0.7.21; version bump, workflows' CLI defaults, e2e app.

## Decisions (auto)
- D1 Option 1 of research: refuse and name the fix; never change the app's grants.
- D2 Patch 0.7.21; publishing is left to the combined release run.

## Phases
1. **Tests first** (`report-role.test.ts`): refused with PUBLIC CREATE on `public`, with CREATE granted to the role on
   another schema, with CREATE on the database, and when the role owns a table. Red before the fix.
2. **Fix**: template, e2e app, README, CHANGELOG, bump.

## Done when
- New tests red before, green after on a real Postgres; deploy suite, typecheck, lint, shellcheck green; CI green.

## Progress
