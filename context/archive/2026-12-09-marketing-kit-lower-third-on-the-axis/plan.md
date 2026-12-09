# Plan: marketing-kit-lower-third-on-the-axis

## Approach
- `src/footage/overlays.ts`: the resolved lower third type takes `isCentred?: boolean`; `placeSideText` gives a lower
  third without `style.side` the centred span as its box and `isCentred: true`; `getSideTextLayout` and
  `getSideTextCard` centre a centred lower third's card in its box, its text and dot still from the card's left.
- `src/footage/overlay-html.ts`, `addSideText`: the clip's class is `center` for a centred lower third.
- `src/footage/draft-overlays.ts`, `getSideTextEvents` (no font measure): a centred lower third's text starts at its
  centred card's left plus padding (`\an1`), as the laid-out path does.
- Docs: README's lower third line, CHANGELOG 0.59.0; version bump with the lockfile.

## Phases
### Phase 1: the lower third on the axis (TDD)
- Tests first (`overlay-lower-third-axis.test.ts`): a lower third without a side has its card's middle on the frame's
  axis (within a pixel) at 1080 and 540 wide, with and without a font measure; left and right sides keep their
  edges; a wrapped one fills the centred span; the dot stays at the card's left; the render markup carries
  `ov ov-lower-third center`; the draft's text event starts at the card's left plus padding.
- `tests/draft-cards-match-render.test.ts`: the lower third's card paint is centred on the frame in the render and the
  draft (within 1 % of the width), besides the existing per-moment match.
- Existing tests that pin a lower third at the left get an explicit `side: "left"` or move to the axis.
- Done when: the new tests pass, typecheck, lint, the marketing-kit suite passes.

## Progress
- [x] Phase 1: the lower third on the axis (`npx vitest run tools/marketing-kit tools/deploy` with Chromium and ffmpeg/libass: 3262 passed, 22 skipped; the new unit tests (8 of 9) and the render-vs-draft axis test fail without the fix and pass with it; typecheck, ESLint and the language gate clean; frames `lower-third-on-the-axis/01-…-before-1080-light.webp`, `02-…-after-1080-light.webp` in the project files)
