---
change_id: db-pglite-0-6-peer
verdict: approved
---

# Implementation review

- The peer is `^0.5.0 || ^0.6.0`; the new test pins both lines, the installed version, and that 0.7 stays out, so a
  future PGlite line needs a deliberate widening.
- The lockfile diff holds only the db manifest's two ranges and the root PGlite entry (0.6.1 → 0.6.3); no workspace-only
  copy, no flag changes. `tools/deploy`'s `^0.6.1` is satisfied by the same root copy.
- The whole db suite passed on 0.6.3, including the template and clone path of `createTestDatabase`.
- README and CHANGELOG name the PostgreSQL 19 data-directory change for `pglite://<dir>`.

Verdict: approved.
