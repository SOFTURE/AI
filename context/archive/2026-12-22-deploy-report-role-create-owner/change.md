---
change_id: deploy-report-role-create-owner
title: "deploy: the report role check refuses a role that may create objects or owns any (issue #1876)"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-xux6c3
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
A report role can neither create objects in the app's database nor own any: `deploy.sh` refuses a role with CREATE on
the database or on any non-system schema (including through PUBLIC), or one that owns a schema, relation, function,
type or the database, and says how to fix it.

## Context
- Issue #1876 (package review, round 4): `prepare_report_role` in
  `tools/deploy/templates/docker/server/deploy.sh.tmpl` checks table, column and sequence privileges and memberships,
  but not CREATE. Postgres 13 and 14 (and clusters upgraded from them) grant CREATE on `public` to PUBLIC, so the
  report role could add objects to a schema the app uses. Ownership of objects is not checked either.

## Scope
- In: refuse CREATE on the database or a non-system schema, and ownership of any schema, relation, function, type or
  the database; message naming the fix for `public`; real-Postgres tests; README; CHANGELOG; patch 0.7.21.
- Out: TEMP on the database (a session's own temporary objects); changing the app's grants automatically.

## Notes
- frame skipped: the review finding names the gap and the fix.

## Done
- The report role check refuses CREATE on the database or a non-system schema (also through PUBLIC) and ownership of
  any schema, relation, function, type or the database; the message names the REVOKE for `public`.
- Version `@softure-ai/deploy` 0.7.21; published by the combined release run.
