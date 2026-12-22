# Implementation review: marketing-kit-cover-text-position

Verdict: approve.

- Drift: none; the plan's cases are all in the test file, and the default path is unchanged (byte-equal test).
- Correctness: `top`'s scrim holds from the frame's top as `title-top`'s does; `upper` and `middle` use the stripe,
  so the sky above `upper` text is not darkened from the frame's top. Placement scales with the band (half-size test).
- Errors: a position on a layout with its own place is refused with a sentence that names the layouts that take it.
- Tests: the new region "upper two thirds" is exercised by a fit and a refusal; every placement anchor kind is used.
