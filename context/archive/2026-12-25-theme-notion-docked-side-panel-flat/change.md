---
change_id: theme-notion-docked-side-panel-flat
title: "theme-notion: a docked SidePanel (list, beside) casts no shadow"
status: archived
roadmap_item: null
branch: claude/theme-notion-docked-side-panel-flat
created: 2026-12-25
updated: 2026-12-25
archived_at: 2026-12-25
---

## Intent
A `SidePanel` with `layout="list"` or `layout="beside"` is a docked column of the page, not a floating layer: it keeps
its border and drops `shadow-menu`. `over` and `left`, which float over the canvas, keep the shadow.

## Context
- Found in an adopting app: a `list` panel next to a plain column of the page threw its menu shadow over that column,
  so the column showed grey patches beside sticky headings and the two looked like different kinds of box.

## Constraints
- Tokens only; the change removes a shadow on two layouts, nothing else in the panel moves.

## Notes
- `research` and `frame` skipped: one class list in `SidePanel.tsx` holds the shadow for every layout.
