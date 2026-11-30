# Implementation review: marketing-kit-punch-in-composes-with-camera

- Plan drift: none; every step is done as planned.
- Correctness: the per-frame sets replace the move's tween only on segments with a punch-in (`isComposed`), so no
  property has two live tweens; the sets start at the segment's first frame and stop before the next segment's start,
  so the next segment's opening `tl.set` is never overwritten. A camera move on a stutter is refused by `validateEdl`,
  a camera on a zoom cut too, so the early `return` skips no tween those segments need.
- Tests: the refusal the change lifts is covered by tests that fail on 0.45.1 (`resolveEdlOverlays` returned the
  camera and Ken Burns refusals); draft and render are both measured, not only their strings.
- Compatibility: films without a punch-in on a moving zoom produce the same markup and filters (the existing compose,
  draft and draft-matches-render tests pass unchanged).
- Verdict: approve.
