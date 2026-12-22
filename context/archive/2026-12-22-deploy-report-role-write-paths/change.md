---
change_id: deploy-report-role-write-paths
title: "deploy: the report role check covers large objects, parameter grants, foreign data and what a report leaves on its role (issue #1876)"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-xux6c3
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
`deploy.sh` refuses a report role that can write through large objects, parameter grants or foreign data, and clears
what an earlier report may have left on its own role, so every report keeps running as a role that only reads.

## Context
- Issue #1876 (package review, round 6) on `prepare_report_role` in
  `tools/deploy/templates/docker/server/deploy.sh.tmpl` (0.7.22): write grants on large objects are not checked;
  `lo_compat_privileges`, parameter grants (Postgres 15+) and foreign servers, wrappers and user mappings are not
  checked; large objects a report creates are owned by the role and refuse every later report; a report may set a
  password or role settings on its own role.

## Scope
- In: the checks and the clean-up in the role SQL; real-Postgres tests; README; CHANGELOG; patch 0.7.23.
- Out: anything outside the role step.

## Notes
- frame skipped: the review finding names the gaps and the fix.

## Done
- The report role check refuses large object writes, `lo_compat_privileges`, parameter grants and foreign data, and
  the role step clears the role's password, settings and large objects before checking.
- Version `@softure-ai/deploy` 0.7.23, published by the combined release run.
