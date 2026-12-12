---
change_id: deploy-pin-traefik-cloudflared
title: "deploy: pin Traefik and cloudflared in IMAGE_PINS like Node and Postgres (issue #1768)"
status: archived
roadmap_item: null
issue: 1768
branch: claude/project-thread-hrb80d
created: 2026-12-12
updated: 2026-12-12
archived_at: 2026-12-12
---

## Intent

The compose file `softure-deploy init` writes still runs `traefik:v3.5` and `cloudflare/cloudflared:2026.10.1` by tag
only. Traefik mounts the Docker socket and terminates TLS, so a moved upstream tag reaches the most privileged
container of the stack on the next `up`. Both images join `IMAGE_PINS` with an exact version and the digest of their
index, refreshed by `npm run image-pins` like Node and Postgres, and the template uses the pins.

## Context

- Issue #1768 (labels: `enhancement`, `pkg: deploy`), the follow-up of #1732 (deploy 0.7.15).

## Constraints

- Behaviour unchanged: Traefik stays on the 3.5 line, cloudflared on the newest release, as today's tags resolve.
- `--check` keeps failing when a pin is behind its source tag, so the release step catches stale pins.

## Notes

- Frame skipped: the issue states the problem and the fix; no product question.

## Done

- `IMAGE_PINS.traefik` (`traefik:v3.5.6@sha256:…`) and `IMAGE_PINS.cloudflared` (`cloudflare/cloudflared:2026.12.0@sha256:…`),
  resolved by `npm run image-pins` (Traefik from its version label, cloudflared from its newest release tag checked
  against `latest`); the compose template runs both; `TEMPLATE_VERSIONS` drops `traefik` and `cloudflared`.
- e2e app regenerated; README and CHANGELOG `Unreleased`; the obsolete quality-review exception `QR-15290dbb` removed.
