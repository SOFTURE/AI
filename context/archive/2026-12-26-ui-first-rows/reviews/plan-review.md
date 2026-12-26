# Plan review: ui-first-rows

Verdict: approve.

- Every test the issue asks for is in Phase 1: server markup with `first` rows; hydration with no recoverable error
  ending with all rows; a marked entry and a mount right after `popstate` drawing all rows from the first render; the
  mark keeping the router's state.
- The tap-versus-back distinction (D3) closes the gap the research found: a tap renders before the router pushes,
  so the old entry's mark alone would wrongly draw every row.
- No windowing (out of scope in the issue): every row is in the document after the first paint.
- Additive exports only: a patch release is right.
