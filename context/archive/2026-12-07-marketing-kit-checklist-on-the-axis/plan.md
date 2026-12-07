# Plan: marketing-kit-checklist-on-the-axis

## Approach
- `src/footage/overlays.ts`, `placeSideText`: a checklist without `style.side` gets `box` = its content width at
  `getCentredLeft(place, width, margin)` and `isCentred: true`; with a side, unchanged. The too-wide refusal stays
  (content wider than the whole room).
- `src/footage/overlay-html.ts`, `addChecklist`: the clip's class is `center` for a centred checklist.
- Docs: the `isCentred` comment, README's checklist line, CHANGELOG 0.53.2; version bump with the lockfile.

## Phases
### Phase 1: the checklist on the axis (TDD)
- Tests first (`overlay-new-kinds.test.ts`): a checklist without a side has its card's middle on the frame's axis
  (within half a pixel), at 1080 and at 540 wide; left and right sides keep their edges; a checklist wider than the
  centred span is pushed inwards and stays inside the safe zone; the render markup carries `ov ov-list center`.
- `tests/new-overlays-match-render.test.ts`: the checklist's card paint is centred on the frame in the render and
  in the draft (within 1 % of the width), besides the existing per-moment match.
- Done when: the new tests pass, typecheck, lint, the marketing-kit suite passes.

## Progress
- [x] Phase 1: the checklist on the axis (`npx vitest run tools/marketing-kit`: 2154 passed, 4 skipped, with Chromium and ffmpeg/libass; the new render-vs-draft axis test fails without the fix and passes with it; typecheck, ESLint and the language gate clean)
