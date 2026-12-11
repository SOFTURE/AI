---
change_id: deploy-container-hardening
status: in_progress
---

# Plan: the generated production stack drops capabilities and privilege gain

Input: change.md, research.md. Complexity: small (one template, its tests, the e2e app, docs).

## Phase 1: hardened services (TDD)

Files: `tools/deploy/templates/docker/prod/docker-compose.yml.tmpl`, `tools/deploy/src/init/generate.test.ts`,
`tools/deploy/e2e/app/`.

- Red test first: every service of the stack (with a database and a worker, with Traefik, with tunnel) has
  `cap_drop: [ALL]` and `security_opt: [no-new-privileges:true]`; Postgres adds exactly CHOWN, DAC_OVERRIDE, FOWNER,
  SETGID, SETUID; Traefik adds NET_BIND_SERVICE; Traefik and migrate are `read_only`; the app and the worker are not.
- Template: the lines per service, with a comment on why the app and the worker keep a writable root.
- Regenerate the e2e app (`npm run e2e-app -w @softure-ai/deploy`); `e2e-deploy.yml` runs the stack on the pull request.

## Phase 2: docs

`tools/deploy/README.md`: the hardening in the compose description, how a kept compose file adopts it, and a section
"Compromised host or leaked secret" (what to rotate for each production secret, the deploy key, sessions and tokens,
rebuild and restore). `SECURITY.md` links it. CHANGELOG `## Unreleased`.

## Decisions (auto)

- Option 1 of the research.
- Both findings in one change: same package, same report, one release.
- Release: patch (dependents pin `^0.7`).

## Progress

- [x] Phase 1: hardened services (55d1a9307)
- [x] Phase 2: docs (01cf5b720)
- [x] Implementation review
