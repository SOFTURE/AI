# Plan: marketing-kit-hook-place-gap

## Approach
- `overlays.ts`: `HOOK_PLACE_GAP_EM` and `getHookPlaceGap(fontSize, isMarked)`; `getTitleContentSize` takes
  `isMarked` and adds the hook title's gap (a place card keeps `0.12` of its title's size); `measureTitle` and
  `getTitleContentBox` pass `isMarked` for a highlighted hook title.
- `overlay-html.ts`: the place row's `margin-bottom` in px from `getHookPlaceGap` (the `.12em` rule removed).
- `draft-overlays.ts`: the first line sits `size * 1.3 + getHookPlaceGap(...)` below the place's line.
- Exports in `src/index.ts`, CHANGELOG 0.54.0, version bump with the lockfile and the deploy tool's accepted range.

## Phases
### Phase 1: the gap (TDD)
- Tests first: `tests/hook-place-clear-of-title.test.ts` (render in Chromium and draft in libass, six hook titles with a
  place, two heading metrics; at least three clear rows between the place's letters and the title), unit tests in
  `overlay-motion.test.ts` (gap values, content height, markup margin, draft offsets).
- Done when: the new tests pass and fail without the fix; typecheck, lint, the marketing-kit overlay and draft suites
  pass.

## Progress
- [x] Phase 1: the gap (`npx vitest run tools/marketing-kit/tests/hook-place-clear-of-title.test.ts`: 13 passed, 11 failed
  without the fix; `npx vitest run tools/marketing-kit/src/footage tools/marketing-kit/tests/draft-*.test.ts
  tools/marketing-kit/tests/overlays-render.test.ts`: overlay and draft suites pass)
