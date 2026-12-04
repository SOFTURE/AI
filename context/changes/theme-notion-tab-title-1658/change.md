---
change_id: theme-notion-tab-title-1658
title: "theme-notion: TabBar tab title tooltip (issue #1658)"
status: archived
roadmap_item: null
issue: 1658
branch: claude/project-thread-34gpj9
created: 2026-12-04
updated: 2026-12-04
archived_at: 2026-12-04
---

## Intent
A tab with a short label (`APP` instead of `owner/APP`) shows its full name as a native tooltip, without a custom
client `linkComponent` that looks the name up by `data-tab`. Issue #1658 (`enhancement`, `pkg: theme-notion`).

## Context
theme-notion 0.52.0: `TabBarItem` has `key`, `label`, `href`, `icon`, `count` and `status`, and the link gets only
`href`, `className`, `data-tab`, `data-size` and `aria-current`. No per-tab attribute reaches the `a`.

## Scope
- `TabBarItem.title?: string`, rendered as `title` on the tab's link and passed to `linkComponent`
  (`TabBarLinkComponent` props gain `title?: string`).
- A tab without `title` renders unchanged markup.
- Tests in the theme's TabBar suite, README, CHANGELOG `Unreleased`, the "NOTION · Design System" artifact.
- Out of scope: a styled tooltip (`Tooltip` component); any other per-tab attribute.

## Decisions (auto)
- Recorded in `plan.md`.

## Notes
- frame skipped: the issue names the prop, where it renders and the acceptance.
- Archived 2026-12-04: `TabBarItem.title` renders as the link's `title` (and reaches `linkComponent`), with tests,
  README, CHANGELOG and the Design System artifact (v143-144).

## Done
`TabBar` tab `title`: a tab's `title` renders as `title` on its link and reaches `linkComponent` (its props type gains
`title`), so a short label (`APP`) shows its full name (`owner/APP`) as the native tooltip. A tab without it renders
unchanged markup. Tests, README, CHANGELOG `Unreleased`, the Design System artifact (v143-144). An app drops the client
`linkComponent` that looked the title up by `data-tab`.
