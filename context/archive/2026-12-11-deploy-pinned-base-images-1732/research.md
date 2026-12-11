---
change_id: deploy-pinned-base-images-1732
---

# Research

## Facts

- Floating tags in templates: `Dockerfile.tmpl` `ARG NODE_IMAGE=node:22-alpine`; `worker.Dockerfile.tmpl`
  `ARG WORKER_BASE_IMAGE=node:22-trixie-slim` and `FROM node:22-trixie-slim AS builder`;
  `docker-compose.yml.tmpl` `image: postgres:{{postgresVersion}}` (the major only, Debian variant);
  `deploy.sh.tmpl` `ensure_tools_image` `FROM postgres:{{postgresVersion}}-alpine`, `COPY --from=node:22-alpine`
  (twice) and, without a database, `FROM node:22-alpine`.
- `postgresVersion` is the compose file's major (`compose-facts.ts`, `TAG_MAJOR` reads `17.12@sha256:…` as 17) or
  `TEMPLATE_VERSIONS.postgres` (16). The helper image tag is `softure-deploy-tools:<cli>-pg<major>`: a new CLI version
  rebuilds it, so a pinned base moves with each release.
- Docker Hub answers from this container: `auth.docker.io` token, `registry-1.docker.io` manifests (the
  `docker-content-digest` header of the index) and config blobs. The node images set `NODE_VERSION`, the postgres
  images `PG_VERSION` (`16.16` alpine, `16.16-1.pgdg…` Debian), from which the exact tag is built; its digest equals
  the floating tag's (checked for node 22 alpine and trixie-slim and postgres 13 to 18, both variants).
- Dependabot's `docker` ecosystem updates `FROM` lines with a literal image; an `ARG` default used in `FROM ${…}` is
  not a documented update target, which is why the package carries the pin instead of relying on the app's bot. The
  `docker-compose` ecosystem updates `image:` lines with a digest.

## Options

1. Pins in the package, refreshed by a script before each release (chosen): one place, reviewed in the release diff.
2. Only document a Dependabot snippet: leaves the ARG default floating. Kept as an addition in the README.
