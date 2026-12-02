---
change_id: theme-notion-filter-chip-touch-1610
title: "theme-notion: FilterChip reaches the touch target on a phone (issue #1610)"
status: archived
roadmap_item: null
issue: 1610
branch: claude/project-thread-hsg9z5
created: 2026-12-02
updated: 2026-12-02
archived_at: 2026-12-02
---

## Intent
`FilterChip` and `FilterChipAdd` take `size="touch"`, which draws the pill at least the touch target (44 px) high below
`md` and keeps the 24 px pill from `md` up, so an app drops its `max-md:h-touch-target max-md:px-3` className
workaround. Issue #1610 (`bug`, `pkg: theme-notion`).

## Context
The pill is `h-6` at every width. `TabBar size="touch"` and `FoldRow size="touch"` already use the `touch-target`
token.

## Scope
- `src/notion/FilterChip.tsx`: a `size` prop on both pills.
- Unit tests, README, CHANGELOG `Unreleased`, the "NOTION · Design System" artifact.
- Out of scope: changing the default size (it stays `h-6` everywhere, so no app moves without asking).

## Decisions (auto)
- Recorded in `plan.md`.

## Notes
- frame skipped: the issue names the gap and the fix it wants.
- Archived 2026-12-02: `FilterChip` and `FilterChipAdd` `size="touch"` ship in theme-notion with tests, README,
  CHANGELOG and the Design System artifact (v123-124).
