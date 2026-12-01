# Plan: marketing-kit-shrink-draft-memory

## Approach
- `buildShrinkFilters`: the zoomed window ends in `format=yuva420p,setpts=PTS-STARTPTS,tpad=start=<first>:color=black@0`
  (no `tpad` when `first` is 0) instead of `format=yuv420p,setpts=PTS-STARTPTS+<first>/30/TB`.

## Phases
### Phase 1: the clear lead (TDD)
- Tests first (red): `overlay-shrink.test.ts`: the hard-cut graph's window line; a window at frame 0 has no `tpad`;
  ffmpeg over 63 s of testsrc2 with a blurred pop at 60 s stays under 400 MB maxrss and outputs 1890 frames.
- Code: `getShrinkLead` in `draft.ts`; CHANGELOG 0.51.1; patch bump.
- Done when: the shrink tests, `tests/shrink-aside.test.ts` (draft vs render pixels, Chromium) and
  `tests/draft-assembly.test.ts` pass; typecheck, lint and build pass.

## Progress
- [x] Phase 1: the clear lead (TDD) (red first: 3 failed, `expected 1605232 to be less than 409600`; after:
  `npx vitest run src/footage/overlay-shrink.test.ts` 22 passed, `PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium npx vitest run tests/shrink-aside.test.ts tests/draft-assembly.test.ts` 50 passed)
