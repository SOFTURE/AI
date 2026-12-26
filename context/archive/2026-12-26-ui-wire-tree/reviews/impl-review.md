# Implementation review: ui-wire-tree

Verdict: approve.

- Contract of #2120: `JSON.stringify(unpackWireText(packWireText(v))) === JSON.stringify(v)` holds for every JSON
  type at the root and nested, key order with integer-like keys, empty values, a missing key, `undefined`
  properties (left out as `JSON.stringify` does) and `-0`; a seeded 600-item view round-trips and writes every name
  once at less than half the size of its JSON.
- Sharing: equal parts come back as one object (also under two record keys); keys are written once per shape;
  an object with a known identity, and a record's value under an identity's key, are written as a delta only when
  shorter; an object equal to an earlier delta-written one reuses that node (the full form is interned as an alias);
  an object nested inside its would-be base round-trips; `identityKey` can be changed or turned off.
- Refusals throw a `TypeError` with the path for a Date, a Map, a class instance, a function, a symbol, a bigint,
  `NaN`, `Infinity`, `undefined` at the root or in an array, an array hole, a cycle and `__proto__`; the same object
  twice without a cycle is accepted. Nineteen malformed texts and a non-object throw `unpackWire: not a packed form`.
- The reader module imports only the node-kind constants: minified and gzipped it is about 1.1 kB, without the
  packer. A 2.9 MB view (2,585 items in four views) packed to 0.40 MB in about 125 ms and read back in about 13 ms
  in this container.
- Deviation from the plan: the tests were written together with the code rather than strictly before it; every
  case in the plan is covered.
- Gates: `npm run typecheck` clean, ESLint on `foundation/ui` clean, `npm run lint:language` clean, ui suite 812
  tests green (64 new), `npm run build -w @softure-ai/ui` green.
