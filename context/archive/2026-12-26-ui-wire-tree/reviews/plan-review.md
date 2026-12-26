# Plan review: ui-wire-tree

Verdict: approve.

- The plan covers the issue's contract (stringify equality with key order, refusals with a path, errors naming the
  operation on a malformed text, shared parts documented) and every test group the issue lists (all JSON types,
  key order, empty values, strings that look like refs, a part under two record keys, an object nested in its base,
  refusals, malformed texts, a seeded 600-item value).
- The ref encoding and "nodes refer only to earlier nodes" let the reader build in one pass and validate as it goes.
- Equal objects must map to one node even when the first was written in full and a later equal one could be a
  delta: the plan checks the full content first. Keep that order in the code and test it.
- Integer-like keys: rebuilding in `Object.keys` order is enough; the test should include one.
- Additive exports only: patch release is right.
