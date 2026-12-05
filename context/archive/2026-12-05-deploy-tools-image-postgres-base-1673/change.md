---
change_id: deploy-tools-image-postgres-base-1673
title: "deploy: the helper image builds for every Postgres major again (issue #1673)"
status: archived
archived_at: 2026-12-05
roadmap_item: null
issue: 1673
branch: claude/project-thread-3v04az
created: 2026-12-05
updated: 2026-12-05
---

## Intent

Close [issue #1673](https://github.com/SOFTURE/AI/issues/1673): `deploy.sh` on a host without Node builds its helper
image `softure-deploy-tools:<cli>-pg<major>` from the floating `node:22-alpine` with `apk add postgresql<major>-client`.
`node:22-alpine` now resolves to Alpine 3.25, which no longer packages `postgresql16-client`, so every Postgres 16 app
fails its next deploy once a neighbour's `maintain` removed its old image. The failure reads "cannot read the
release's deploy.json", and the quiet build hides apk's message.

## Context

Labels: `bug`, `pkg: deploy`. Package: `tools/deploy` (`@softure-ai/deploy` 0.7.12 on npm). Template:
`tools/deploy/templates/docker/server/deploy.sh.tmpl`.

## Scope

- The helper image of a database app carries the client tools of the compose file's Postgres major whatever Alpine
  release `node:22-alpine` floats to.
- A failed build prints the build's output (its tail) to stderr.
- A database app's deploy, maintain and cleanup build the helper image in a step of its own, so a failed build reads
  `result|failed|tools-image|cannot build the helper image …`.
- README (host requirements, steps) and CHANGELOG `## Unreleased`.

## Constraints

- A host with Node and `npx` keeps using them; no helper image is built there.
- The image tag stays `softure-deploy-tools:<cli>-pg<major>` (the `tools-images` cleanup reads it).
- An app without a database builds its image only when a step needs it, as before.

## Notes

- Framing: skipped. The issue names the cause (the floating Alpine base drops a Postgres major) and the fixes.
- Delivered by efb8ac1 (helper image base, failure output, tools-image step, tests) and 58866e9 (docs); merged
  through the pull request that closes #1673.

## Done

- `@softure-ai/deploy`: the helper image of a host without Node builds from `postgres:<major>-alpine` with Node from
  `node:22-alpine`, so every Postgres major builds whatever Alpine the images float to; a failed build prints its
  output and ends deploy, maintain or cleanup with `result|failed|tools-image|…`; README and CHANGELOG
  `## Unreleased`. Released as a patch (0.7.13).
