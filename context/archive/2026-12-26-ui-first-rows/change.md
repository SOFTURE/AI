---
change_id: ui-first-rows
title: "ui: draw a long list's first rows first (issue #2116)"
status: archived
roadmap_item: null
issue: 2116
branch: claude/project-thread-jbg9nx
created: 2026-12-26
updated: 2026-12-26
archived_at: 2026-12-26
---

## Intent
`useFirstRows(total, { first })` in `@softure-ai/ui` answers how many rows of a long list a client component draws
now: the first `first` rows on the server, while hydrating and on the first render of a screen opened by a tap, and
all of them right after the first paint (in a transition). A screen the owner comes back to (the browser's back or
forward) draws all rows from its first render, so the browser can restore the scroll position. `PendingRows` is a
hidden spacer that holds the height of the rows still to come. Closes #2116.

## Context
- Issue #2116 (`enhancement`, `pkg: ui`): an adopting app wrote this locally for two lists of 50 rows; documents fell
  from 690/581 KB to 285/213 KB and tap-to-screen on a phone profile from about 725 ms to about 425 ms.
- Builds on `packColumns` (0.3.16): the README puts the two side by side.

## Constraints
- No hydration mismatch: the server's markup and the hydrating render draw the same rows.
- Every row is in the document after the first paint (no windowing): find-in-page, anchors and screen readers see
  the whole list.
- The history mark keeps the state the router stored in the entry.
- Additive exports only: a patch release (twelve packages peer on `^0.3.0`).

## Notes
- `frame` skipped: the issue states the problem, the measurement, the API and the tests.
