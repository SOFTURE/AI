---
change_id: deploy-pinned-base-images-1732
title: "deploy: init pins its base and database images to a version and digest (issue #1732)"
status: archived
archived_at: 2026-12-11
roadmap_item: null
issue: 1732
branch: claude/project-thread-kq58oe
created: 2026-12-11
updated: 2026-12-11
---

## Intent

Close [issue #1732](https://github.com/SOFTURE/AI/issues/1732): the files `softure-deploy init` generates build and run
floating major tags (`node:22-alpine` in the Dockerfile's `ARG NODE_IMAGE`, `node:22-trixie-slim` in the worker
Dockerfile, `postgres:<major>` in the compose file, `postgres:<major>-alpine` and `node:22-alpine` in deploy.sh's
helper image). A release can then pull an upstream image nobody tested or reviewed into the containers that hold the
app's secrets. The package ships exact pins (version and digest) and refreshes them before each release, so an app's
package bump carries a reviewed base image bump.

## Context

Labels: `pkg: deploy`. Package: `tools/deploy` (`@softure-ai/deploy` 0.7.13 on npm). Templates:
`tools/deploy/templates/Dockerfile.tmpl`, `worker.Dockerfile.tmpl`, `docker/prod/docker-compose.yml.tmpl`,
`docker/server/deploy.sh.tmpl`. Found by a security review of an adopting app.

## Scope

- One generated source of truth, `tools/deploy/src/init/image-pins.ts` (`IMAGE_PINS`, exported), written by
  `tools/deploy/scripts/refresh-image-pins.mjs` from Docker Hub (`npm run image-pins -w @softure-ai/deploy`;
  `--check` reports stale pins).
- Every image init writes uses the pin: Dockerfile `ARG NODE_IMAGE`, worker builder and `WORKER_BASE_IMAGE` default,
  the compose `postgres` service, the helper image's `FROM postgres:<major>-alpine` and `COPY --from=node`.
  A Postgres major outside the table keeps its floating tag.
- README (a section on pinned images, refreshing them, the app's own Dependabot `docker` and `docker-compose`
  entries) and CHANGELOG `## Unreleased`.

## Constraints

- `NODE_IMAGE` stays a build argument (mirrors for Docker Hub limits: `init-image.mjs`, the e2e workflow).
- The compose database keeps the Debian variant (switching an existing volume to musl would change collations).
- Files init already wrote stay the app's: nothing rewrites them.
- No test reaches Docker Hub: the refresh script runs by hand before a release.

## Notes

- Framing: skipped. The issue names the risk and the shape of the fix.
- Delivered by 8e29d8d (pins, refresh script, templates, tests) and a1e22c5 (docs); merged through the pull request
  that closes #1732.

## Done

- `@softure-ai/deploy`: the files `init` writes build and run base and database images pinned to a version and the
  digest of their index (`IMAGE_PINS`, refreshed before each release with `npm run image-pins`); README "Pinned base
  images" with the app's Dependabot `docker-compose` entry; CHANGELOG `## Unreleased`. Rides the next deploy release.
