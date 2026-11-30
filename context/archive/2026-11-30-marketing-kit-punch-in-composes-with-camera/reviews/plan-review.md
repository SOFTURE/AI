# Plan review: marketing-kit-punch-in-composes-with-camera

- Backward compatibility (Critical, accepted): punch-ins on segments without a zoom of their own keep their two tweens
  and their draft expression; a film without a punch-in on a moving zoom has no new `tl.set`. Pinned by the existing
  compose and draft tests, which must pass unchanged.
- GSAP overwrites (Critical, accepted): the per-frame sets replace the move's tween on that segment instead of joining
  it, so one property never has two live tweens.
- Seek precision (Warning, accepted): each set is placed at its frame's time floored to the millisecond and never
  before the segment's own opening set; the Chromium test seeks exact frame times.
- Draft and render alike (Warning, accepted): compared at the hold and outside the rise and fall, where the draft's
  linear ramps and the render's `sine.inOut` agree; the in-between difference is today's and out of scope.
- Cap (Suggestion, accepted): documented in the README and the CHANGELOG.
- Verdict: approve.
