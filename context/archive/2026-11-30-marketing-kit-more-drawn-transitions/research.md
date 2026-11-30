# Research: marketing-kit-more-drawn-transitions

- Drawing: `buildDrawnTransitionFilters` gets the outgoing tail and the incoming head (exactly the transition's
  frames, yuv420p, 30 fps) and returns filter chains; the whip splits its frames between the two shots (`trim`,
  `concat`), the card draws one chain per frame and `interleave`s them, the paper `blend`s with expressions of `N`,
  `X`, `Y`. These three patterns cover the new kinds: per-frame expressions (`overlay` with `eval=frame` and `n`,
  `crop` with `n`, `rotate` with `n`, `zoompan` with `on`, `blend` with `N`) and per-frame steps (`enable='eq(n,k)'`).
- ffmpeg 6.1 (CI and the app's worker image) has `rgbashift`, `rotate`, `overlay` with `eval=frame`, `blend`
  `all_expr`.
- Callers: the draft plan carries `drawn: { kind, frames }`; the picture plan carries `fade.kind`. Both need the
  segment's style (direction, match) passed to the builder, nothing else.
- Overlap: `getTransitionOverlapFrames` and `validateEdl`'s length check read `DRAWN_TRANSITION_FRAMES`, so a new
  kind gets its overlap and its check from its frame count.
- Sound: `SOUND_EFFECT_MOMENTS` and `TRANSITION_MOMENTS` list transitions by name; a new kind needs its entry.
- Unknown answered: a match cut cannot find the subject itself (the kit sees no faces); the app knows the faces, so
  the EDL carries the subject's position on each side (`match`) and the kit draws the move.
