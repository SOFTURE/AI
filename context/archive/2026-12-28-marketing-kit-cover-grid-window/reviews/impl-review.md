# Implementation review: marketing-kit-cover-grid-window

Verdict: approve.

- Matches the plan: one size, `fit` with `grid` default and `frame` as before, backdrop, low anchor; D4 kept (`middle`
  and offsets unchanged).
- Correctness: the crop's ranges always keep the window covered (the focus margin yields, tested at focus 1.0); the
  people boxes, the tone sample and `focusPoint` read the same crop as the drawing, and the backdrop is part of the
  sampled layer, so `tone: "auto"` reads what is drawn under the text.
- Found and fixed during implementation: an SVG Gaussian blur darkened the band's edges (transparent outside the
  frame); replaced by a clamped box blur in JS on the 135×240 backdrop. A frame-filling blurred copy showed the
  subject twice; replaced by the photo's edge strips stretched over the bands.
- Tests assert exact rows and pixels; the old behaviour stays covered under `fit: "frame"`.
- Risk accepted: covers drawn with defaults change (minor 0.84.0, CHANGELOG "Migrate").
