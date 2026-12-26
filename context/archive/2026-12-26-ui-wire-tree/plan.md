# Plan: ui-wire-tree

## Approach
`src/ui/wire-tree-read.ts` (the reader, no React): types `PackedWire<Value>` and `WireText<Value>`,
`unpackWire(packed)` and `unpackWireText(text)`. It checks the form while it builds (every ref in range, nodes refer
only to earlier nodes, shapes are string lists, no `__proto__`) and throws `Error("unpackWire: …")` otherwise.
`src/ui/wire-tree-pack.ts` (the packer): `packWire(value, options?)` and `packWireText(value, options?)`.
Both exported from the root index; README "Client boundary" section; CHANGELOG under 0.3.19.

Node kinds (first element is the kind):
- `[0, ref…]` array;
- `[1, keyRef, valueRef, …]` record: an object whose key list no other object has (ids as keys), keys as primitive
  refs so an id that is also a value is written once;
- `[2, shape, ref…]` shaped object: values in the shape's key order;
- `[3, base, shape, position, ref, …]` an object written against node `base`: the shape is its own key order, the
  listed positions carry their own values, every other key reads `base[key]`.

Packer, two passes: (1) walk and check the value (path in every error), count how many objects use each key list;
(2) build bottom-up. Every node is hash-consed on its integer content (a numeric hash with a bucket compare, no
string per node), so an equal part is written once and comes back as one shared object. An object whose identity
key (option `identityKey`, default `"key"`) holds a string is written against the first object built with that
identity; an object with no identity of its own sitting under a property named by an identity is written against
that object; the delta form is used only when it is shorter than the full one, and an object equal to an earlier one
always reuses that node. Finally primitives are renumbered by how often the nodes refer to them.

## Decisions (auto)
- D1 Home `@softure-ai/ui`, next to `packRows` (research).
- D2 Names `packWire` / `unpackWire` / `packWireText` / `unpackWireText`, `PackedWire<Value>`, `WireText<Value>`
  (a branded string, so the type survives the props).
- D3 Identity key configurable, default `"key"` as in the issue; `identityKey: null` turns the delta form off.
- D4 `undefined` object properties are left out (as `JSON.stringify` does); everything else not plain JSON throws a
  `TypeError` naming the path (`$.items[3].date`).
- D5 No built-in freezing: the README says the unpacked value shares equal parts and must not be changed in place,
  and shows deep-freezing in tests as the app does.

## Phase 1 (red test first)
- `tests/wire-tree.test.ts`: every JSON type at the root and nested; key order including integer-like keys; empty
  array, object, string; a missing key stays missing; `undefined` properties dropped; strings that look like refs
  (`"-1"`, `"0"`) and numbers equal to refs; a part shared under two record keys comes back as one object; equal
  objects in two lists written once; an object written against its identity (only the differing fields in the form);
  a record value written against the object its key names; an object nested inside the object it would be written
  against; refusals (Date, Map, class instance, function, symbol, bigint, NaN, Infinity, cycle, `__proto__`,
  array hole) with the path; malformed texts and values (not JSON, wrong top-level, ref out of range, forward node
  ref, unknown node kind, bad shape, `__proto__` shape key, record key not a string) throw naming the operation;
  a seeded 600-item value round-trips and writes every name once; the text form round-trips and is shorter than
  `JSON.stringify` on a repetitive value; types (`expectTypeOf`).
- Implement both files, exports, README, CHANGELOG.
- Done when: ui suite, typecheck, lint (incl. language gate), ui build green.

## Risks and rollback
- New exports only; nothing existing changes. Rollback: revert the PR.

## Progress
- [x] Phase 1 (d703fbc): `wire-tree-read.ts`, `wire-tree-pack.ts`, `wire-tree-kinds.ts`, 64 new tests, README,
  CHANGELOG 0.3.19. ui suite 812 passed; typecheck, ESLint, language gate clean; ui build green.
