# Plan review: ui-guarded-action-redirect

Verdict: approve.

- Covers the issue's test ask: a redirect-shaped rejection is rethrown and not logged, a plain rejection still
  becomes the rejected state; adds HTTP fallbacks, which the issue names too.
- D1 keeps `next` an optional peer; D2's prefix check errs toward letting Next handle its own errors, which is the
  safe side (the alternative re-creates the bug).
- Patch with the bump in the same PR, as for #2052.
