# Implementation review: ui-wire-pack

Verdict: approve.

- Acceptance of #2052: `unpackRows(packRows(rows, spec))` equals the rows without the dropped keys (two list fields,
  empty lists, `null`s, nested objects); identities compared by content (key order ignored, D2); the packed form
  survives `JSON.parse(JSON.stringify())` unchanged; `unpackRows`/`unpackColumns` return the row type
  (`expectTypeOf`), and the spec only accepts list fields and their item keys (`@ts-expect-error`).
- `RetainedSlot` keeps the last children on `null`, `false` and `undefined` (D5), renders a fresh element in place so
  an input's typed value survives a `null` render and a new element, and `useIsSlotActive` reads `isActive`
  (`null` outside a slot). The built `dist/ui/retained-slot.js` keeps its `"use client"` directive.
- Gaps of the reference fixed without changing its API: key-order identities (D2), a key only a later row has in
  `packColumns` (D3), a non-array list field named in the error (D4).
- Gates: `npm run typecheck` clean, ESLint on `foundation/ui` clean, `npm run lint:language` clean, ui suite 730
  tests green (16 new), repository tests green, `npm run build -w @softure-ai/ui` (8.2 kB gzip, unchanged).
