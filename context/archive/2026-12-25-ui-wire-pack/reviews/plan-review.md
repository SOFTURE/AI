# Plan review: ui-wire-pack

Verdict: approve.

- Every test the issue asks for is in Phase 1 (round trip with nested lists, empty lists, `null`s, dropped keys;
  identities by content; plain JSON; the slot keeps, replaces, context value), plus typed input surviving, which is
  the slot's purpose.
- D2, D3, D5 fix the gaps the research found in the reference without changing its API.
- Additive exports only: a patch release is right (twelve packages peer on `^0.3.0`).
