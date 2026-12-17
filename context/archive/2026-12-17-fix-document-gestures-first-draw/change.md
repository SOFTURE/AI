---
change_id: fix-document-gestures-first-draw
title: "Wait for the first page draw in the DocumentViewer gesture tests"
status: archived
roadmap_item: null
issue: null
branch: claude/project-thread-r9flzu
created: 2026-12-17
updated: 2026-12-17
archived_at: 2026-12-17
---

## Intent
The theme-notion DocumentViewer gesture tests read the fitted width only after the first page draw, so they pass
however late that draw lands. master CI on 611ab1e failed one of them ([run](https://github.com/SOFTURE/AI/actions/runs/49978573899), job "unit and repository tests
(2/4)"): `expected 1600 to be +0`, the fitted width read as 0.

## Context
`openViewer()` in `themes/theme-notion/tests/notion/document-gestures.test.tsx` waited only for the page element;
the fake engine records the width on `renderPage`, which can run after that. Three tests read
`engine.widths[0]` or the draw count right after `openViewer()`.

## Constraints
- Test-only change; no component code, no release.

## Notes
- research skipped: the cause is shown by the failing assertion and reproduced locally (see plan Progress).
- frame skipped: a test race, no product question.

## Done
- `openViewer()` in the gesture tests waits for the fake engine's first page draw, so the fitted width and the draw
  count are read after that draw; a delayed draw no longer fails the tests.
