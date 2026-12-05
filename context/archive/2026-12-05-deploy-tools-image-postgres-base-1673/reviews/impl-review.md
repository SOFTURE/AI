---
change_id: deploy-tools-image-postgres-base-1673
verdict: approved
---

# Implementation review

Reviewed the branch against plan.md (master 8c6fa98).

- Phase 1 (efb8ac1): `ensure_tools_image` of a database app writes `FROM postgres:<major>-alpine`, `ENTRYPOINT []`,
  `COPY --from=node:22-alpine` of `node` and `npm`, and a `RUN` that links npm, checks `node --version` and installs
  the two CLIs; no `apk`. The no-database image keeps `node:22-alpine`. The build runs without `--quiet`, its output is
  captured and, on failure, its last 30 lines and `deploy: cannot build the helper image <tag>.` go to stderr.
  `build_tools_image` (database template only) opens step `tools-image` before the settings step of deploy, maintain
  and cleanup on a host without Node and fails with `cannot build the helper image <tag> (its output is above); <what
  stays undone>`. A host with Node never reaches it. The e2e app's `deploy.sh` is regenerated (`npm run e2e-app`).
- Tests: four were red before the change (the Dockerfile and build flags, the deploy failure line and stderr, the new
  maintain failure, init's `FROM postgres:17-alpine`), green after. The real generated function was run against
  Docker here: its failure path prints the build's tail and the message; the success path (same Dockerfile) was built
  for 13 to 18 in research and ran both CLIs as a non-root user.
- Phase 2 (58866e9): README (host requirements, the result line's `tools-image`) and CHANGELOG `## Unreleased` with a
  Migrate line.
- Gates: `vitest tools/deploy` 1000 passed, 18 skipped; typecheck, ESLint and the language gate clean (pre-commit);
  `npm run build` ok.

Verdict: approved.
