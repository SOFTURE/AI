# Plan: marketing-kit-panel-steps

## Approach
- `footage/panels.ts`: types and schema of `motion`, `steps`, `exit`; the shape check lets a span with motion hold
  more panels than its first layout (the extra ones start hidden).
- `footage/panel-motion.ts`: easing, `getPanelsMotion` (every panel's window and picture position per frame),
  `findPanelsMotionProblems`, `buildPanelsPicture` (the static builder, or masks and per-frame `overlay` expressions
  on `n`); `draft.ts` and `picture.ts` call it; `edl.ts` checks and diff lines.
- Exports, regenerated `schema/edl.schema.json`, README, CHANGELOG, version 0.62.0, `tools/deploy` range.

## Phases
### Phase 1: steps and exit (test-after)
- Tests: `footage/panel-motion.test.ts`: schema; easing values; a stepped reveal's windows and pinned pictures per
  frame; a move keeps its offset; slide, shrink, cut exits; centre and full settle; every problem message; exact
  expressions; a span without motion keeps 0.61.0's filters; ffmpeg: a six-step reveal from `single` to `stack` with a
  cut exit, a slide with centre settle, a shrink with full settle, each drawn by the draft (half size) and the picture,
  compared on every frame of every step and exit.
- Done when: new tests pass, the marketing-kit suite, typecheck and lint pass; cost measured.

## Progress
- [ ] Phase 1: steps and exit
