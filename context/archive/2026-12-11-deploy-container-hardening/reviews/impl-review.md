---
change_id: deploy-container-hardening
verdict: approved
---

# Implementation review

Reviewed the branch against plan.md (master 95043b2).

- Phase 1 (55d1a9307): the template gives `traefik` `read_only`, `cap_drop: [ALL]`, `cap_add: [NET_BIND_SERVICE]`
  and `no-new-privileges`; `app` and `worker` `cap_drop: [ALL]` and `no-new-privileges`; `migrate` the same plus
  `read_only`; `postgres` `cap_drop: [ALL]`, `cap_add` CHOWN, DAC_OVERRIDE, FOWNER, SETGID, SETUID and
  `no-new-privileges`. A header comment says why the app and the worker keep a writable root. Three new tests were
  red before the template change and pass after; the worker's exact-shape test carries the two new keys. The e2e
  app is regenerated (`npm run e2e-app`), and `e2e-scripts.test.ts` passes.
- The same service settings started real images here (Docker 29.9): Postgres 16 Debian and 17 Alpine initialised
  with an init script and passed `pg_isready`; Traefik v3.5 bound :80/:443 read-only with its ACME volume.
- Phase 2 (01cf5b720): README "Least privilege" bullet under init and the section "Compromised host or leaked
  secret" (deploy key, clean or rebuild, database roles, every required secret, deploy, sessions and tokens);
  SECURITY.md links it; CHANGELOG `## Unreleased` with a Migrate line. The claims about tokens were checked in
  `modules/mcp-access/src/server/tokens.ts` and `oauth.ts` (password change cut-off).
- Gates: `vitest tools/deploy` and `tests/repo` pass; typecheck, ESLint and the language gate clean (pre-commit).

Verdict: approved.
