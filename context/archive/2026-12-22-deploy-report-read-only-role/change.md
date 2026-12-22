---
change_id: deploy-report-read-only-role
title: "deploy: report reads through a role that can only read, and refuses psql meta-commands (issue #1876)"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-xux6c3
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
`deploy.sh report` keeps its promise: a report never changes the app's data and runs nothing but SQL, whatever the
file holds. Read-only is enforced by the database's privileges, not only by session settings a file could change.

## Context
- Issue #1876 (package review): the report of `tools/deploy` is documented as read only, but the guarantee rests on
  session settings and on the app's own role, which may write; psql also reads its own meta-commands from the file.
- `deploy.sh` (template `tools/deploy/templates/docker/server/deploy.sh.tmpl`, report branch) runs
  `psql --single-transaction` in the postgres service as `REPORT_ROLE` (the app's DATABASE_URL role by default).

## Scope
- In: a dedicated report role (default `softure_report`) that deploy.sh keeps up to date as the cluster superuser
  before each report (SELECT and USAGE only) and checks can change no data; the report refuses a file with a
  backslash (psql meta-commands); tests (server-files stub, real Postgres); init default and warning; README, header
  comment, CLI usage, CHANGELOG; e2e app regenerated; patch release.
- Out: the `run` command (ops scripts, which may write by design); a separate Postgres connection from another
  container; production deploys.

## Notes
- frame skipped: the review finding names the gap and the fix options.

## Done
- `deploy.sh report` reads as `softure_report` (or the `--report-role` role), which it prepares before each report
  with SELECT and USAGE only and refuses when it can change data; a SQL file with a backslash is refused.
- `init` defaults the report role to `softure_report`; the compose-role warning is gone.
- Released as `@softure-ai/deploy` 0.7.19 (CHANGELOG with the migration note).
