---
change_id: theme-notion-page-header-title-row-1652
title: "theme-notion: PageHeader actions on the title row (issue #1652)"
status: archived
roadmap_item: null
issue: 1652
branch: claude/project-thread-x617h0
created: 2026-12-04
updated: 2026-12-04
archived_at: 2026-12-04
---

## Intent
A screen whose only header action is a quiet secondary link puts it on the right of the title row from md up, and
under the description on a phone, without restyling the header's children. Issue #1652 (`pkg: theme-notion`).

## Context
theme-notion 0.51.0: `PageHeader` always renders `actions` in a row under the description (`mt-3 flex flex-wrap
gap-1`), and that wrapper has no `data-slot`, so an adopting app reaches into the header's markup with arbitrary
variants to move it.

## Scope
- `PageHeaderProps.actionsPlacement?: "below" | "title-row"` (default `"below"`). `"title-row"`: from md up the
  actions sit on the h1's row, right-aligned and centred on the title; below md they stay under the description.
- The actions wrapper gets `data-slot="page-header-actions"` in both placements.
- Unit tests, a gallery case, the class fixture and visual baselines, README, CHANGELOG `Unreleased`, the
  "NOTION · Design System" artifact.
- Out of scope: any other change to the header's layout; `PageLayout` passes the prop through its `header` already.

## Decisions (auto)
- Recorded in `plan.md`.

## Notes
- frame skipped: the issue names the prop, its values and the acceptance.
- Archived 2026-12-04: `PageHeader` takes `actionsPlacement="title-row"` and marks its actions with
  `data-slot="page-header-actions"`, with tests, a gallery case, README, CHANGELOG and the Design System artifact
  (v141-142).

## Done
`PageHeader` `actionsPlacement`: `"title-row"` puts the actions (with the status) on the title's row from md up,
right-aligned and centred on the title, a long title wrapping to their left; below md they stay under the description.
`"below"` (the default) keeps today's layout. The actions wrapper carries `data-slot="page-header-actions"`. Tests,
gallery case, fixture, baselines, README, CHANGELOG `Unreleased`, the Design System artifact (v141-142). An app drops
the arbitrary variants it put on the header to move its last child next to the title.
