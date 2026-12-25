# Plan review: db-read-batch

Verdict: approve.

- Every test the issue lists maps to Phase 1, plus precision and string-mode cases the JSON path would otherwise
  break (D1).
- D2 keeps the main entry free of React; the optional peer matches how `pg` and PGlite are already declared.
- The render test uses real React and a real RSC renderer, not a mock of `cache`.
- Minor is right: new exports only; check the dependents' ranges on `@softure-ai/db` at release time.
