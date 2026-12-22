---
change_id: deploy-report-role-own-cleanup
title: "deploy: the report role step cleans up only a role deploy created, and keeps that clean-up when it refuses (issue #1876)"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-xux6c3
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
`deploy.sh` clears a password, role settings and large objects only on a report role it created itself, keeps that
clean-up even when the role is then refused, names a role's own default privileges in the refusal, and reads
`lo_compat_privileges` as a report session would get it.

## Context
- Issue #1876 (package review, round 7) on `prepare_report_role` (0.7.23): the clean-up also runs on an existing role
  that deploy did not create (its large objects are removed and the role then passes); a refusal rolls the clean-up
  back, so a role a report gave a password keeps it; default privileges a report set on its own role block later
  reports without saying why; `lo_compat_privileges` is read in the superuser's session, where a role setting of the
  superuser can hide the value a report session gets. The README does not say that a report may `NOTIFY`.

## Scope
- In: the role SQL, real-Postgres tests, README, CHANGELOG, patch 0.7.24.
- Out: anything outside the role step.

## Notes
- frame skipped: the review finding names the gaps and the fix.

## Done
- The report role step cleans up only a role it created (marked by a comment), in a statement that stays when the
  role is refused; default privileges of the role get their own refusal; `lo_compat_privileges` is read as a report
  session gets it; the README notes that a report may send notifications.
- Version `@softure-ai/deploy` 0.7.24, published by the combined release run.
