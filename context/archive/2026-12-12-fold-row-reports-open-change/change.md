---
change_id: fold-row-reports-open-change
title: "theme-notion: FoldRow reports when the reader opens or folds it"
status: archived
roadmap_item: null
branch: claude/fold-row-open-change
created: 2026-12-12
updated: 2026-12-12
archived_at: 2026-12-12
---

## Intent
A long list of fold rows (an adopting app's clip list, 50 rows) renders each row's opened content only once the row is
open, so the hidden content of every row stays out of the page and its RSC payload. `FoldRow` takes
`onOpenChange(isOpen)`, called on the native `toggle` event, for a client component that keeps the state.

## Context
- Found while an adopting app measured its clip list on a production build: 50 rows weigh 2.0 MB raw (56 KB gzipped),
  of it 0.92 MB the RSC payload of the server-rendered rows and 3.5 KB of hidden opened content per row. A client list
  with lazy content needs to know when a row opens; `FoldRow` is a native `<details>` with no client state and no way
  to hear its `toggle`.

## Scope
- `onOpenChange` on `FoldRow` (both layouts), README, CHANGELOG, minor release 0.62.0.
- Out of scope: client state inside `FoldRow` (it stays stateless), the adopting app.

## Decisions (auto)
- A callback rather than a `lazy` mode with its own state: `FoldRow` stays usable in server components with no client
  code, and the app decides what to render.

## Notes
- research and frame skipped: one missing prop on one component, the need measured above.

## Done
`FoldRow` takes `onOpenChange(isOpen)`, wired to the `<details>` `toggle` event in both layouts; without it the markup is
unchanged. Tests (red first): the callback on open and fold, a client row rendering its content only while open (with
and without actions), identical markup. README, CHANGELOG, theme-notion 0.62.0.
