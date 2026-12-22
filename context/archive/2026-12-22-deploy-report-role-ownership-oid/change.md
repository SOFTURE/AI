---
change_id: deploy-report-role-ownership-oid
title: "deploy: the report role check finds every object the role owns and keeps the role name's case (issue #1876)"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-xux6c3
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
`deploy.sh` refuses a report role that owns any object in the cluster (any kind, any database, shared objects too),
and treats the role name exactly as written, so a role with capital letters is checked as itself.

## Context
- Issue #1876 (package review, round 5): the ownership check of 0.7.21 in `prepare_report_role`
  (`tools/deploy/templates/docker/server/deploy.sh.tmpl`) reads five catalogs of the current database; other object
  kinds (collations, operators, extensions, large objects), other databases and tablespaces are missed. It also casts
  the name with `::regrole`, which folds an unquoted name to lower case, so a role with capital letters (allowed by
  `--report-role`) fails every report or is checked as another role.

## Scope
- In: one ownership check over `pg_shdepend` (deptype `o`) by the role's OID taken from `pg_roles` by exact name;
  real-Postgres tests (collation, another database, large object, a mixed-case role); README note that the role step
  grants USAGE on every schema; CHANGELOG; patch 0.7.22.
- Out: grants the role holds in other databases (a report session cannot leave its database).

## Notes
- frame skipped: the review finding names the gaps and the fix.

## Done
- The report role check refuses a role that owns any object (any kind, any database, shared objects) and looks the
  role up by its exact name.
- README notes the USAGE grants; version `@softure-ai/deploy` 0.7.22, published by the combined release run.
