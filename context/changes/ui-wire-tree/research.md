# Research: ui-wire-tree

## Where it goes
- `@softure-ai/ui` already ships the client-boundary helpers `packRows` / `packColumns` (`src/ui/wire-pack.ts`,
  #2052) and documents them in the README section "Client boundary". The new pack belongs next to them; a package of
  its own would be a new package for two functions (the issue allows either).
- The issue asks for the packer and the reader in separate modules, so a client bundle that imports only the reader
  does not carry the packer. The root index re-exports both; `"sideEffects"` lists only CSS, so a bundler drops the
  unused one.

## Why `packRows` does not fit (from the issue, checked against `wire-pack.ts`)
- `packRows` packs one flat list; the value here is a tree.
- `packColumns` turns a missing key into `null` and reorders keys to the union order; the app's
  `JSON.stringify` hashes need exact key order and missing keys.
- Nothing is shared across lists.

## Form
`{ p, s, n, r }`:
- `p`: primitives (string, finite number, boolean, null), most referenced first, so the common ones get short refs.
- `s`: shapes, each an object's key list in its own order, written once.
- `n`: nodes, each referring only to earlier nodes, so the reader builds them in one pass in order.
- `r`: the root ref.
- A ref is an integer: `>= 0` is `p[ref]`, `< 0` is `n[-ref - 1]`.

## Platform facts that matter
- Object key order: integer-like keys come first in ascending order, then string keys in insertion order. The packer
  reads `Object.keys` of the input (already in that order) and the reader inserts in the same order, so the rebuilt
  object enumerates identically.
- `JSON.stringify` leaves out object properties whose value is `undefined`; for the stringify contract the packer
  leaves them out too. An `undefined` array element (or a hole) would become `null` in JSON: refused as not plain.
- `-0` stringifies as `0`; a `Map` keyed by number treats `-0` and `0` as one key, so they share one primitive.
- Assigning `obj["__proto__"] = x` on a plain object sets its prototype: the packer refuses the key, and the reader
  refuses it in a shape or a record key (a malformed text).
- React Flight walks every value of a client component's props; a string is copied as one chunk. The issue measured
  about 70 ms more for the packed tree as props than for one string on a pinned core.
