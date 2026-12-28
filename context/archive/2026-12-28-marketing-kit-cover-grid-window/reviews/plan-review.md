# Plan review: marketing-kit-cover-grid-window

Verdict: approve, with two fixes applied to the plan.

- The window's rows are derived from the frame (centre 3:4), so a non-default `size` keeps working; covered by the
  geometry test.
- Fix applied: the focus margin must never force the photo off the window (the photo always covers the window wins
  over the margin); the crop test includes a focus at y 1.0.
- Fix applied: the people and the tone sample read the cover as drawn, so the backdrop layer goes into the sample's
  layer too, not only into the final drawing.
- The low anchor's fallback keeps every title that fitted before fitting now (five lines at 80 px), tested.
- Lessons: none of `context/foundation/lessons.md` bears on cover geometry beyond testing exact rows, which the tests do.
