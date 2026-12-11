---
change_id: deploy-pinned-base-images-1732
status: archived
---

# Plan: init pins its base and database images (issue #1732)

Input: change.md, research.md. Complexity: small (one generated module, four templates, tests, docs).

## Phase 1: pins and templates (TDD)

Files: `tools/deploy/src/init/image-pins.ts` (generated), `tools/deploy/scripts/refresh-image-pins.mjs`,
`tools/deploy/package.json` (`image-pins` script), `tools/deploy/src/init/generate.ts`, `src/init/index.ts`, the four
templates, `tools/deploy/src/init/*.test.ts`, `tools/deploy/tests/*.test.ts`, the regenerated e2e app.

- Red tests first: every `IMAGE_PINS` entry matches `<image>:<exact tag>@sha256:<64 hex>` and its exact tag starts with
  its major; the generated Dockerfile's `ARG NODE_IMAGE` is `IMAGE_PINS.node`; the worker Dockerfile's builder and
  `WORKER_BASE_IMAGE` are `IMAGE_PINS.nodeDebian`; the compose `postgres` image is `IMAGE_PINS.postgres["16"]` (17 for
  a compose on 17); the helper image uses `postgresAlpine` and `node`; a major outside the table (12) keeps
  `postgres:12` and `postgres:12-alpine`; compose-facts reads `postgres:17.12@sha256:…` as 17.
- `generate.ts` adds `nodeImage`, `nodeWorkerImage`, `postgresImage`, `postgresToolsImage` values; templates use them.

## Phase 2: docs

README (pinned images, the refresh step in the release flow, the app's Dependabot entries) and CHANGELOG
`## Unreleased`.

## Decisions (auto)

- Pins cover majors 13 to 18 (the majors the helper image was checked for in #1673).
- The cloudflare `backup-verify.yml` CI service (`postgres:<major>`) stays floating: a throwaway CI database that
  holds no app secret.
- `examples/next-app` and `modules/ops` README keep their floating examples; the ops README points to the pins.
- Release: patch with the other deploy changes in flight, `deploy-cli-version` defaults bumped with it.

## Progress

- [x] Phase 1: pins and templates (8e29d8d)
- [x] Phase 2: docs (a1e22c5)
- [x] Implementation review
