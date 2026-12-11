---
change_id: deploy-container-hardening
verdict: approved
---

# Plan review

Reviewed against change.md, research.md and master (95043b2).

- QR-a4fdad1a: every service loses the default capability set and privilege gain; the added capabilities are the
  smallest sets that started the real images here (Postgres Debian and Alpine, Traefik v3.5). The e2e deploy runs the
  generated stack on the pull request, which covers app, migrate, Postgres and Traefik.
- Read-only roots stop where the research shows writes the deploy cannot see (ISR cache, worker tools); the template
  comment says so, so a later review can weigh it.
- QR-49a8436a: the README section covers every secret the compose file requires, the deploy key, sessions and tokens,
  and when to rebuild.
- Risk: none for running apps (init does not rewrite a kept compose file).

Verdict: approved, no changes.
