---
change_id: ui-wire-pack
title: "ui: wire packing of repeated rows for client components and a slot that retains its last children (issue #2052)"
status: archived
roadmap_item: null
issue: 2052
branch: claude/project-thread-cfmjb6
created: 2026-12-25
updated: 2026-12-25
archived_at: 2026-12-25
---

## Intent
Two client-boundary helpers in `@softure-ai/ui` that cut the weight a server component hands a client component:
`packRows` / `unpackRows` send each distinct identity of a repeated list item once (a legend) and the rows as flat
tuples; `packColumns` / `unpackColumns` send the keys of flat records once. `RetainedSlot` + `useIsSlotActive` keep
the last element the server sent and go on rendering it while the server sends none. Closes #2052.

## Context
- Issue #2052 (`pkg: ui`): an adopting app cut its three heaviest views from 1158/742/750 KB to 348/225/314 KB of
  HTML with these helpers (chart rows repeating 40 series identities; a form drawn hidden on every tab).
- The issue carries reference implementations and the tests the package needs.

## Constraints
- `unpackRows(packRows(rows, spec))` equals `rows` without the dropped keys; nothing rounded or renamed; the packed
  form is plain JSON; the packed type carries the row type.
- No new dependency; the pack functions have no React.
- Patch release (twelve packages peer on `^0.3.0`).

## Notes
- `frame` skipped: the issue states the problem, the measurement, the API and the tests.
