---
change_id: theme-notion-alert-dialog-body-1628
title: "theme-notion: an AlertDialogBody that scrolls long content between a header and footer kept in view (issue #1628)"
status: archived
roadmap_item: null
issue: 1628
branch: claude/project-thread-jg18f1
created: 2026-12-02
updated: 2026-12-02
archived_at: 2026-12-02
---

## Intent
A confirmation that lists many things (every item a bulk action will send, then a result per item with a Retry) stays
inside the viewport on a phone: its height is capped at the viewport's gutter, the list scrolls, and the title and the
buttons stay in view. The theme gives that without the app wrapping its list in its own `max-h-80 overflow-y-auto`
container. Issue #1628 (`enhancement`, `pkg: theme-notion`).

## Context
`AlertDialogContent` is a fixed, centred `grid` with no maximum height and no scrolling part, so a long confirmation
grows past the viewport and its footer leaves the screen. `DialogContent size="form"` with `DialogFooter sticky`
(#1515) solved the same problem for the dialog.

## Scope
- A new `AlertDialogBody` part: the content between the header and the footer, scrolling inside.
- `AlertDialogContent` with a body: its height capped at `100dvh - 2rem`, laid out as a column where the header and the
  footer keep their height and the body takes the rest and scrolls.
- Unit tests (red first), a gallery case and its baselines, the upstream deltas, the parity fixture, README,
  CHANGELOG `Unreleased`, the "NOTION · Design System" artifact.
- Out of scope: the adopting app; `Dialog`, `Sheet`.

## Decisions (auto)
- Recorded in `plan.md`.

## Notes
- frame skipped: the issue names the problem, the wanted behaviour and two shapes for it.

## Done
`AlertDialogBody` holds a long confirmation between the header and the footer: with it, `AlertDialogContent` is capped
at the viewport's gutter (`max-h-[calc(100dvh-2rem)]`) and becomes a column where the header and the footer keep their
height (`shrink-0`) and the body scrolls (`min-h-0 flex-1 overflow-y-auto`, bleeding to the edges with `-mx-6 px-6`),
so the title and the buttons stay in view in both sizes. An alert without a body keeps its height by content. Unit
tests (red first), the `AlertDialog[body]` gallery case and its 4 baselines, upstream deltas, parity fixture, README,
CHANGELOG `Unreleased`, the Design System artifact (v132-133). Ships in the next theme-notion release; an adopting app
drops its `max-h-80 overflow-y-auto` wrapper for `AlertDialogBody`.
