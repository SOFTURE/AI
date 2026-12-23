---
change_id: theme-notion-page-layout-min-column
title: "theme-notion: PageLayout column does not grow with a long unbreakable word (issue #1998)"
status: archived
roadmap_item: null
issue: 1998
branch: claude/project-thread-uzkt24
created: 2026-12-23
updated: 2026-12-23
archived_at: 2026-12-23
---

## Intent
A direct child of `PageLayout` holding a long unbreakable word (an issued token in a `break-words` box) wraps inside
the page on a 390 px phone instead of widening the page.

## Context
- Issue #1998: `PageLayout` is `grid w-full min-w-0 gap-4` with an implicit `auto` column. `min-w-0` applies to the
  grid, not to its items; their `min-width: auto` lets the longest word set the track's width.

## Scope
- `PageLayout` gets `grid-cols-1` (`repeat(1, minmax(0, 1fr))`), so the track's minimum is zero.
- A browser geometry test at the phone width in `visual/fit.spec.ts`; the unit tests follow the new class list.
- CHANGELOG, then a theme-notion release; the NOTION · Design System artifact gets the same class.

## Decisions (auto)
- `grid-cols-1` rather than `[&>*]:min-w-0`: it is the cause named in the issue and keeps a child's own min-width
  rules intact.

## Notes
- frame skipped: the issue names the cause, the fix and the test.

## Done
- `PageLayout` has `grid-cols-1`: a child with a long unbreakable word wraps on a 390 px phone (#1998).
