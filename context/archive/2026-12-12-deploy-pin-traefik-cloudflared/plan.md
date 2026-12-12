# Plan: deploy-pin-traefik-cloudflared

## Approach
`IMAGE_PINS` gains `traefik` (`traefik:v3.5.x@sha256:…`, from the floating `v3.5` and its
`org.opencontainers.image.version` label) and `cloudflared` (`cloudflare/cloudflared:YYYY.M.P@sha256:…`, the newest
release tag, which must match `latest`'s digest). `pinImage` takes the repository and a version reader, so labels and
the tag list fit next to `Env`. The template uses `{{traefikImage}}` and `{{cloudflaredImage}}`; `TEMPLATE_VERSIONS`
drops `traefik` and `cloudflared`.

## Phases
1. **Pins and the refresh script.** Script resolves the two new pins; regenerate `image-pins.ts`; unit tests for the
   new pins' shape (test-first in `image-pins.test.ts`).
2. **Template, e2e app and docs.** Compose template and `generate.ts`; generate tests assert both pinned images;
   regenerate `e2e/app`; README and CHANGELOG `Unreleased`.

## Done when
- Generated compose files name both pinned images; `npm run image-pins -- --check` passes; deploy tests, typecheck,
  ESLint, the language gate and build are green.

## Progress
- [x] 1 Pins and the refresh script (image-pins tests 6/6; `npm run image-pins` resolved traefik:v3.5.6 and cloudflared 2026.12.0) — 1212d5b
- [x] 2 Template, e2e app and docs (tools/deploy + tests/repo/deploy* 1365 passed; typecheck, ESLint, language gate, build green) — 09a8d89

## Decisions (auto)
- Traefik follows `v3.5` (today's line), not `v3`: a minor bump of the edge proxy is a change of its own.
- cloudflared follows `latest` through its newest `YYYY.M.P` tag, so the refresh bumps it like the others.
- `TEMPLATE_VERSIONS.traefik` and `.cloudflared` are removed rather than kept stale; the CHANGELOG says so.
