---
change_id: deploy-report-role-write-check
title: "deploy: the report role check refuses every way a role could change table data (issue #1876)"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-xux6c3
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
`deploy.sh` reads a report only as a role that cannot change the app's tables or sequences by any grant: role
membership, column grants, TRIGGER, REFERENCES, MAINTAIN and sequence privileges included. The README states the
guarantee as it is.

## Context
- Issue #1876 (package review, round 2): the role check of 0.7.19 (`prepare_report_role` in
  `tools/deploy/templates/docker/server/deploy.sh.tmpl`) looks at role attributes, three predefined roles and
  table-level INSERT/UPDATE/DELETE/TRUNCATE. A role named with `--report-role` could still hold a membership (also
  NOINHERIT, usable with SET ROLE), a column-level grant, TRIGGER, or UPDATE/USAGE on a sequence.

## Scope
- In: refuse a role that is a member of any role, holds any table privilege other than SELECT (column level too) or
  USAGE/UPDATE on a sequence; real-Postgres tests per grant; README wording of the guarantee; CHANGELOG; patch bump.
- Out: CREATE on schemas (every role may create in `public` on Postgres 13 and 14), temporary tables and large
  objects (no app data), functions the app declared SECURITY DEFINER.

## Notes
- frame skipped: the review finding lists the missed grants and the fix.

## Done
- The report role check refuses any membership and any privilege but SELECT on tables, columns and sequences.
- The README states what read only covers.
- Version `@softure-ai/deploy` 0.7.20 (with deploy-report-argument-backslash); published by the combined release run.
