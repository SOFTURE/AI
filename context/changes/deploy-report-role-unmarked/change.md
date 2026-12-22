---
change_id: deploy-report-role-unmarked
title: "deploy: the report role step refuses an unmarked role with a password and reads lo_compat_privileges as Postgres does (issue #1876)"
status: impl_reviewed
roadmap_item: null
issue: 1876
branch: claude/project-thread-xux6c3
created: 2026-12-22
updated: 2026-12-22
---

## Intent
A report role deploy did not mark is refused when it has a password, the default role an earlier deploy created is
adopted (marked) when it is clean, and `lo_compat_privileges` counts as on for every value Postgres reads as on.

## Context
- Issue #1876 (package review, round 8) on `prepare_report_role` (0.7.24): roles created by 0.7.19 to 0.7.23 carry no
  mark, so a password a report set on such a role is never cleared and the role passes. `lo_compat_privileges` values
  such as `t`, `y` or `ye` (prefixes Postgres accepts) are not seen as on, and `pg_file_settings` lines that are not
  applied count.

## Scope
- In: the role SQL, real-Postgres tests, README and CHANGELOG (the adoption step), patch 0.7.25.
- Out: anything outside the role step.

## Notes
- frame skipped: the review finding names the gaps and the fix.
