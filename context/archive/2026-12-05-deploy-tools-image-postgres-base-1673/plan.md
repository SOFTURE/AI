---
change_id: deploy-tools-image-postgres-base-1673
status: archived
---

# Plan: the helper image builds for every Postgres major again (issue #1673)

Input: change.md, research.md. Complexity: small (one template, its tests, docs).

## Phase 1: helper image base and build failure (TDD)

Files: `tools/deploy/templates/docker/server/deploy.sh.tmpl`, `tools/deploy/tests/server-files.test.ts`,
`tools/deploy/tests/init-cli.test.ts`.

- Red tests first: the database helper image's Dockerfile is `FROM postgres:16-alpine`, `ENTRYPOINT []`, `COPY
  --from=node:22-alpine` of node and npm, `RUN … node --version && npm install --global …` (no apk); docker builds it
  without `--quiet`; a failed build (the stub prints apk's message) ends the deploy with `result|failed|tools-image|
  cannot build the helper image softure-deploy-tools:9.9.9-pg16 (its output is above); nothing was restarted.` and
  stderr carries the build's message; init-cli checks `FROM postgres:17-alpine` instead of `postgresql17-client`.
- `ensure_tools_image`: new Dockerfile for a database app (the no-database one keeps `node:22-alpine`); build without
  `--quiet`, output captured; on failure its last 30 lines and `deploy: cannot build the helper image …` go to stderr.
- `build_tools_image` (database template only): on a host without Node, `begin_step tools-image` and build before
  the settings step of deploy, maintain and cleanup; a failure `fail`s with the step's own message.
- Header comments of the template follow.

## Phase 2: docs

README (host requirements; maintain and deploy steps list `tools-image` where steps are listed) and
`tools/deploy/CHANGELOG.md` `## Unreleased`.

## Decisions (auto)

- Option 3 of the research: `postgres:<major>-alpine` as the base, Node copied from `node:22-alpine`.
- The `tools-images` cleanup is unchanged: with a base that builds, every app can rebuild its image at any time, which
  the README already says.
- No `step|tools-image|ok` line on success: the step only names a failure, so the step lines of a good run stay as
  they are.
- Release: patch (0.7.13), with the `deploy-cli-version` defaults bumped with it.

## Progress

- [x] Phase 1: helper image base and build failure (efb8ac1)
- [x] Phase 2: docs (58866e9)
- [x] Implementation review
