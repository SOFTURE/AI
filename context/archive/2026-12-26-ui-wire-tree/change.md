---
change_id: ui-wire-tree
title: "ui: a lossless pack for nested data sent to client components (issue #2120)"
status: archived
roadmap_item: null
issue: 2120
branch: claude/project-thread-0uc5t2
created: 2026-12-26
updated: 2026-12-26
archived_at: 2026-12-26
---

## Intent
A lossless pack for plain nested JSON data that a server component or a server action hands a client component,
next to `packRows` (#2052), for the case it does not cover: a tree of lists, records keyed by id and nested objects
that repeat the same entities. `packWire` writes equal parts once, an object's keys once per shape, and an object
with the same identity as an earlier one only by its differing fields; `packWireText` sends the whole form as one
JSON text, so React's Flight serializes one string instead of a tree of small arrays. `unpackWire` /
`unpackWireText` rebuild the value in the browser. Closes #2120.

## Context
- Issue #2120 (`enhancement`, `pkg: ui`): an adopting app cut its heaviest screen from 3.37 MB to 0.85 MB of page
  document (RSC navigation 2.86 MB to 0.68 MB, a whole-screen action answer 2.40 MB to 0.55 MB) with this form.
- The app compares a hash of `JSON.stringify(item)` on both sides, so the unpacked value must equal the input to the
  character: key order kept, a missing key kept missing.

## Constraints
- `JSON.stringify(unpackWire(packWire(v))) === JSON.stringify(v)` for every plain JSON value, key order included.
- Anything that is not plain JSON (a date, a map, a class instance, a function, a non-finite number, a cycle,
  `__proto__` as a key) is refused with a `TypeError` naming the path.
- A text or value that is not a packed form throws an `Error` naming the operation, so the caller can fall back.
- The reader is a separate module from the packer, no React, no new dependency.
- Patch release (twelve packages peer on `^0.3.0`).

## Notes
- `frame` skipped: the issue states the problem, the measurement, the form and the contract.
