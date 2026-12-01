---
change_id: theme-notion-dialog-header-sticky
title: "theme-notion: DialogHeader sticky, the mirror of DialogFooter sticky (issue #1576)"
status: archived
roadmap_item: null
issue: 1576
branch: claude/project-thread-cgoete
created: 2026-12-01
updated: 2026-12-01
archived_at: 2026-12-01
---

## Intent
A long details dialog keeps its title and its close button in view while the body scrolls: theme-notion ships
`DialogHeader sticky`, the mirror of `DialogFooter sticky` (#1515), so an app stops copying the footer's classes onto
`DialogHeader` by hand. Issue #1576 (theme-notion).

## Context
theme-notion 0.43.0 has `DialogFooter sticky` and `DialogContent size="form"`, but no sticky header. The content's
close button is `absolute` inside the scrolling content, so it scrolls away with the body as well.

## Scope
- `DialogHeader sticky`: `sticky -top-6 -mx-6 -mt-6 z-10 border-b border-border bg-popover px-6 py-4`, room on the
  right for the close button, `data-sticky="true"`.
- `DialogContent`'s close button stays in view above a sticky header (both close button sizes, every dialog size).
- A documented pattern for a details header: a muted line of facts (ID, a tag, the owning record) above the title.
- Upstream deltas, unit tests, a gallery case with a long body and both sticky edges, the class fixture, README,
  CHANGELOG `Unreleased`, the "NOTION · Design System" artifact.
- Out of scope: a dedicated `eyebrow` slot component (the pattern is documented instead); changing the default,
  non-sticky header.

## Decisions (auto)
- Recorded in `plan.md`.

## Notes
- frame skipped: the issue names the gap and the proposed classes.
- Archived 2026-12-01: `DialogHeader sticky` ships in theme-notion with tests, gallery, README and the Design System artifact (v117-118).

## Done
`DialogHeader sticky`: a long details dialog keeps its header at the top edge with a bottom border while the body
scrolls, and the content's close button stays above it at the same corner in every size and at both close button
sizes. README documents the details-header pattern (a line of facts above the title). Tests, gallery, fixture, visual
baselines, CHANGELOG `Unreleased`, the Design System artifact (v117-118). Rides the next theme-notion release.
