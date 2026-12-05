---
change_id: deploy-tools-image-postgres-base-1673
verdict: approved
---

# Plan review

Reviewed against change.md, research.md and master (8c6fa98).

- Acceptance of #1673: a Postgres 16 app on a host without Node builds its helper image again, whatever Alpine
  `node:22-alpine` floats to; the base comes from the same Postgres major the compose file runs, so no package table
  can go stale. Checked by real builds for 13 to 18 in research.
- The two diagnosis gaps are covered: the build's output on stderr, and a `tools-image` step in the result line of a
  database app's deploy, maintain and cleanup.
- The eager build is limited to database apps, which always need the image; an app without a database keeps building
  it only for hooks or retention.
- Hosts with Node are untouched; the tag format and the cleanup are unchanged.
- Risk: a later `postgres` image without `libstdc++` would fail the build loudly (node --version in the RUN), not
  silently.

Verdict: approved, no changes.
