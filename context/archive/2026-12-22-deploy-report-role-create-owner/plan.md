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
- [x] Phase 1: tests first (4763180). Red before the fix: 5 real-Postgres tests (PUBLIC CREATE on public, CREATE on an
  app schema, CREATE on the database, an owned function, an owned type).
- [x] Phase 2: template, e2e app, README, CHANGELOG, deploy 0.7.21 with the workflows' CLI defaults (c09ff4c);
  `image-pins --check`: every pin matches.
- Gates: `npm run typecheck` exit 0; `npm run lint:language` exit 0; shellcheck of the e2e deploy.sh exit 0;
  `npx vitest run tools/deploy tests/repo/deploy-workflows.test.ts tests/repo/deploy-cloudflare-action.test.ts` with a
  local Postgres 16: 60 files, 1415 passed.
