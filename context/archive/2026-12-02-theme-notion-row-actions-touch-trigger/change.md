---
change_id: theme-notion-row-actions-touch-trigger
title: "theme-notion: RowActionsMenu's trigger and SortableHandle take the touch size below md (issue #1620)"
status: archived
roadmap_item: null
issue: 1620
branch: claude/project-thread-7hwa2v
created: 2026-12-02
updated: 2026-12-02
archived_at: 2026-12-02
---

## Intent
Below `md`, the `RowActionsMenu` trigger and the `SortableHandle` are 44 x 44 px, the touch target the theme gives its
other phone controls, wherever they are rendered (not only inside a `ListEntry`), so an app stops adding
`className="max-md:size-touch-target"` by hand. From `md` up they keep their current pointer sizes. Issue #1620
(bug, theme-notion).

## Context
theme-notion 0.46.0: the trigger is `Button size="icon"` (28 px), the handle `size="icon-sm"` (24 px) on every
width. `ListEntry` stretches the trigger to 44 px through its slot wrapper, but a card outside it (a board card) gets
28 px. The menu items and the confirmation buttons already are touch-sized (#1492, #1502). `Button` has
`icon-touch-compact` (44 px below `md`, 28 px from `md`) since #1536.

## Scope
- `RowActionsMenu` trigger: `size="icon-touch-compact"`.
- `SortableHandle`: `max-md:size-touch-target` on top of `size="icon-sm"`.
- Unit tests, README note, CHANGELOG `Unreleased`, visual baselines if the gallery changes, the "NOTION · Design
  System" artifact.
- Out of scope: a `size` prop on either component (the issue offers it as an alternative); other controls.

## Decisions (auto)
- Recorded in `plan.md`.

## Notes
- frame skipped: the issue names the gap, the target size and the acceptance test.
- Archived 2026-12-02: the trigger and the handle are touch-sized below `md` with tests, fixture, phone baselines, README, CHANGELOG and the Design System artifact (v127-128).

## Done
`RowActionsMenu`'s trigger (`size="icon-touch-compact"`) and `SortableHandle` (`max-md:size-touch-target`) are 44 x 44
below `md` wherever they sit, 28 x 28 and 24 x 24 from `md`. Tests, slot fixture, phone visual baselines, README,
CHANGELOG `Unreleased`, the Design System artifact (v127-128). An app drops its `max-md:size-touch-target` overrides.
