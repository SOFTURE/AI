---
change_id: theme-notion-badge-wrap-1609
title: "theme-notion: a Badge that wraps its text in a narrow container (issue #1609)"
status: open
roadmap_item: null
issue: 1609
branch: claude/project-thread-6g3yt4
created: 2026-12-02
updated: 2026-12-02
---

## Intent
`Badge` takes a `wrap` prop: the badge grows in height and wraps its words instead of clipping them on one line, keeping
its colours and padding, so a chip in a narrow container (a Kanban column of about 170 px) can be read whole. Issue
#1609 (`enhancement`, `pkg: theme-notion`).

## Context
theme-notion 0.45.0: every `Badge` is `whitespace-nowrap overflow-hidden max-w-full`, and the `tag` variant is fixed at
`h-5`, so a text wider than its container is cut. An adopting app passes `h-auto min-h-5 whitespace-normal
break-words` through `className` on each chip as a workaround.

## Scope
- `wrap?: boolean` on `Badge` (`src/ui/badge.tsx`), default `false` (today's single line unchanged).
- Unit tests, a gallery case, the class fixture and visual baselines where they change, README, CHANGELOG
  `Unreleased`, the "NOTION · Design System" artifact.
- Out of scope: `Status` and `ResultBadge` (they keep their ellipsis and `title`).

## Decisions (auto)
- Recorded in `plan.md`.

## Notes
- frame skipped: the issue names the gap and the prop it wants.
