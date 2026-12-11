---
change_id: quality-review-accept-floating-image-tags
title: "quality review: accept the generated stack's floating image tags (QR-15290dbb)"
status: archived
archived_at: 2026-12-11
roadmap_item: null
issue: null
branch: claude/project-thread-mdvix9
created: 2026-12-11
updated: 2026-12-11
---

## Intent

The security review of the hardening branch (f443b64, report pull request #1731) suggests pinning the images
`softure-deploy init` writes (`traefik:v3.5`, `postgres:<major>`, `node:22-alpine`) to an exact version and digest
(QR-15290dbb). Record it as an accepted exception in `quality-review.ignore`, with the reason.

## Scope

- One entry in the root `quality-review.ignore`.

## Notes

- Research and framing: skipped. The decision rests on how init works (below), no code changes.

## Decisions (auto)

- Accept, not pin. Init writes the compose file and the Dockerfile once and the app owns them afterwards; a pinned
  digest freezes the image until the app bumps it, and adopting apps have no bump bot for their compose files. The
  floating minor tags pull upstream security patches on every image build and deploy, which is the safer default for
  the internet-facing Traefik and Postgres. `cloudflared` stays pinned because it has no stable minor tag.

## Done

- `quality-review.ignore`: QR-15290dbb accepted with the reason above.
