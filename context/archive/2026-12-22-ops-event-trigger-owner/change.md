---
change_id: ops-event-trigger-owner
title: "ops: existing-database.sql keeps event trigger functions with the superuser"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-8d12oh
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
A review of `modules/ops` (#1876) found that `recipes/existing-database.sql` can hand the function behind the
`softure_ledgers_read_only` event trigger to the migrator role, when the operator leaves `public` out of
SOFTURE_APP_SCHEMAS. An event trigger's function must stay with the superuser that created the trigger: the two-role
recipe exists so that a migrator credential never reaches beyond the app's schemas.

## Scope
- `existing-database.sql` leaves every event trigger function (return type `event_trigger`) out of the ownership
  transfer; its header says so.
- A real-Postgres test of the recipe (`modules/ops/tests/existing-database.test.ts`).
- CHANGELOG entry, patch release.
- Out of scope: moving the function out of `public` (the deploy template's copy of `01-roles.sql` would have to follow,
  and the function is safe once its owner is the superuser).

## Decisions (auto)
- Filter on the return type rather than on the one function's name: no event trigger function, ours or an app's,
  should change owner; only a superuser can create an event trigger.
- Patch release: no API, the recipe only transfers less.
