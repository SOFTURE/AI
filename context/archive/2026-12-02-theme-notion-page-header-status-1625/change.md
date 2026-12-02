---
change_id: theme-notion-page-header-status-1625
title: "theme-notion: a status slot on the PageHeader actions row (issue #1625)"
status: archived
roadmap_item: null
issue: 1625
branch: claude/project-thread-5o7beo
created: 2026-12-02
updated: 2026-12-02
archived_at: 2026-12-02
---

## Intent
`PageHeader` takes a `status` slot: how fresh the page's data is ("Read 14:02", "Updated 2 Dec") sits on the actions
row, after the actions and pushed to the right, and stays on the right when it wraps under the actions on a phone.
Issue #1625 (`enhancement`, `pkg: theme-notion`).

## Context
theme-notion 0.47.0: `PageHeader` has `actions` only. An adopting app composes a full-width flex row into `actions`
(the actions, then the status with `ms-auto`); every app with a "last read / last synced" line would write the same
wrapper.

## Scope
- `status?: ReactNode` on `PageHeaderProps`; `PageLayout`'s `header` takes it through the same type.
- Unit tests, the gallery case, the class fixture and visual baselines where they change, README, CHANGELOG
  `Unreleased`, the "NOTION · Design System" artifact.
- Out of scope: any other header layout change; without `status` the markup stays byte for byte the same.

## Decisions (auto)
- Recorded in `plan.md`.

## Notes
- frame skipped: the issue names the gap and the prop it wants.
- Archived 2026-12-02: `PageHeader` takes `status` and ships with tests, gallery cases, README, CHANGELOG and the
  Design System artifact (v130-131).

## Done
`PageHeader` `status`: how fresh the page's data is sits on the actions row, after the actions, in small muted text,
pushed to the end with `ms-auto`, so it stays on the right when it wraps under the actions on a phone; with no actions
it is alone on that row, on the right; `data-slot="page-header-status"` marks it; `PageLayout`'s `header` takes it.
Without `status` the markup is unchanged. Tests, gallery cases, fixture, visual baselines, README, CHANGELOG
`Unreleased`, the Design System artifact (v130-131). An app drops its own flex wrapper around the actions.
