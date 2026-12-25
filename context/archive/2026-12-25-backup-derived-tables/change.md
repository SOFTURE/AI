---
change_id: backup-derived-tables
title: "core + db + deploy + backup + jobs: modules declare derived tables, and backups leave their rows out (issue #2053)"
status: archived
roadmap_item: null
issue: 2053
branch: claude/project-thread-gh90n1
created: 2026-12-25
updated: 2026-12-25
archived_at: 2026-12-25
---

## Intent
A module names the tables that hold only derived rows (`derivedTables` in its manifest and `module.json`). Every
backup of an app leaves those rows out, keeps the table definitions, and the backup verification does not count
them, with no deploy.json edit. `@softure-ai/jobs` declares its derived result tables. Closes #2053.

## Context
- Issue #2053 (`pkg: core`, `pkg: deploy`, `pkg: backup`), found while carrying #2047 (`jobs.derived_results`,
  `jobs.result_readers`, today listed by hand in deploy.json `database.excludeTableData`).
- Backups are taken by `deploy.sh` (deploy and maintain, through `softure-deploy backup` or `pg_dump` in the
  postgres container) and by `softure-backup run` (hosts without a server). Neither has the app's modules at dump time.

## Constraints
- Declared once, in the manifest; no generated list for the app to keep in sync.
- `excludeTableData` keeps working beside it.
- deploy.sh stays within bash 3.2.
- The jobs part waits for #2047 to merge.

## Notes
- `frame` skipped: the issue states the problem, the proposal and the acceptance.
