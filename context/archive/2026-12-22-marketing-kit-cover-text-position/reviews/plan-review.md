# Plan review: marketing-kit-cover-text-position

Verdict: approve.

- Safety: without `textPosition` every layout gets the placement its region gave before (same anchor, same fit rows,
  same scrim), so existing covers draw byte for byte; one test proves it for `kicker-title` with the accent box.
- Contract: the fit check and the scrim read the same placement the block was laid out with, so a higher text keeps
  its check and takes its scrim along.
- Scope kept: no person detection, no free offset (an app can ask for those later); no new dependency.
