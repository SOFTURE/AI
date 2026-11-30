---
change_id: theme-notion-touch-compact-size
title: "theme-notion: a responsive control size, touch on a phone and compact from md up (issue #1536)"
status: archived
roadmap_item: null
issue: 1536
branch: claude/project-thread-d6rti5
created: 2026-11-30
updated: 2026-11-30
archived_at: 2026-11-30
---

## Intent
theme-notion ships a responsive control size: the 44 px touch target below `md` and the theme's 28 px control from
`md` up, on `Button` (and so on `AlertDialogAction` and `AlertDialogCancel`, which take the button's sizes) and on
`SelectTrigger`, so an app stops adding `md:h-7 md:px-2.5` on top of `size="touch"` by hand. Issue #1536
(`enhancement`, theme-notion).

## Context
theme-notion 0.42.0 has `Button` sizes `touch` and `icon-touch` and `SelectTrigger size="touch"` (#859), fixed at
44 px on every width. The README tells an app to bring the desktop size back with `className="md:h-7 md:px-2.5"`; an
adopting app repeats that override 16 times across about 9 files.

## Scope
- `Button`: new sizes `touch-compact` (44 px high below `md`, the `default` size from `md`) and `icon-touch-compact`
  (44 x 44 below `md`, 28 x 28 from `md`). `AlertDialogAction` and `AlertDialogCancel` get them through their `size`
  prop, which already is the button's.
- `SelectTrigger`: new size `touch-compact` (44 px high below `md`, 28 px from `md`).
- Upstream deltas, unit tests, the gallery case, the class fixture, README, CHANGELOG `Unreleased`, the
  "NOTION · Design System" artifact.
- Out of scope: changing `touch` itself (an app may want 44 px on a desktop too); other controls with a touch size.

## Decisions (auto)
- Recorded in `plan.md`.

## Notes
- frame skipped: the issue names the gap and the proposed size.
- Archived 2026-11-30: `touch-compact` sizes ship in theme-notion with tests, gallery, README and the Design System artifact (v115-116).

## Done
`Button` sizes `touch-compact` and `icon-touch-compact` and `SelectTrigger size="touch-compact"`: the 44 px touch target
below `md`, the theme's 28 px control from `md` up; `AlertDialogAction` and `AlertDialogCancel` take them through
their `size`. Tests, gallery, fixture, visual baselines, README, CHANGELOG `Unreleased`, the Design System artifact
(v115-116). An app drops its `md:h-7 md:px-2.5` overrides.
