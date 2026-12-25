# Plan: ui-wire-pack

## Approach
`src/ui/wire-pack.ts` (no React): `packRows`, `unpackRows`, `packColumns`, `unpackColumns` and the types
`PackedRows<Row>`, `PackedColumns<Row>`, `PackSpec<Row>`, from the issue's reference. `src/ui/retained-slot.tsx`
(`"use client"`): `RetainedSlot({ isActive, children })` and `useIsSlotActive()`. Both exported from the root
index; README section on the client boundary (with the rule from the issue); CHANGELOG under Unreleased.

## Decisions (auto)
- D1 Both in `ui` (see research): one package, one release, the issue's title.
- D2 Legend identities are keyed by a canonical JSON with object keys sorted at every depth, so equal identities
  share one entry whatever their key order.
- D3 `packColumns` takes the union of keys in first-seen order (a key only a later row has is kept); a row that lacks
  a key gets `null` there, as in the reference.
- D4 A list field that is not an array throws an `Error` naming the row index and the key (a caller bug).
- D5 `RetainedSlot` treats `null`, `undefined` and booleans as "nothing sent" (React renders none of them), so
  `{isOpen && <Form />}` keeps the form.
- D6 Names: `RetainedSlot` with `isActive`, `useIsSlotActive` (returns `null` outside a slot), as the issue suggests.

## Phase 1 (red test first)
- `tests/wire-pack.test.ts`: round trip with two list fields, empty lists, `null`s, nested objects, dropped keys;
  equal identities in another key order share one legend entry; the packed form survives `JSON.parse(JSON.stringify())`
  unchanged; the legend is smaller than the rows; a non-array list throws; `packColumns` round trip, empty input,
  a key only a later row has; types: `unpackRows` returns the row type (`expectTypeOf`).
- `tests/retained-slot.test.tsx`: keeps the last children when given `null` or `false`; replaces them with new ones
  and keeps an input's typed value across a `null` render and a fresh element (state preserved by reconciliation);
  `useIsSlotActive` reads `isActive`, `null` outside.
- Implement both files, exports, README, CHANGELOG.
- Done when: ui suite, typecheck, lint (incl. language gate), ui build green.

## Risks and rollback
- New exports only; nothing existing changes. Rollback: revert the PR.

## Progress
- [x] Phase 1 (6e2aac5): red first (16 new tests failed: no exports), then green. ui suite 730 passed;
  typecheck, ESLint, language gate clean; ui build 8.2 kB gzip; dist `retained-slot.js` keeps `"use client"`.
