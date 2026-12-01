# Plan: marketing-kit-shrink-lead-ffmpeg7

## Approach
- `getShrinkLead` returns the window's chain ending in `[<id>w2]`, a `color=c=black@0:s=<draft>:r=30,format=yuva420p,
  setsar=1,trim=end_frame=<first>` source and `concat=n=2:v=1:a=0` into `[<id>l]`; no lead when `first` is 0.

## Phases
### Phase 1: a lead of its own (test-after, measured first on the failing ffmpeg)
- Repro: the app's failed graph on its worker image (ffmpeg 7.1.5, 1536 MB limit): killed with `tpad`, 125 MB with
  `color` + `concat`.
- Code: `draft.ts` `getShrinkLead`; tests in `overlay-shrink.test.ts` (graph lines, no concat at frame 0, maxrss regex
  `kB|KiB`, filters `concat` and `color`); CI step in job `footage-image` runs the memory test under ffmpeg 7.1;
  CHANGELOG 0.51.2.
- Done when: the shrink tests, `tests/shrink-aside.test.ts` and `tests/draft-assembly.test.ts` pass; typecheck, lint.

## Progress
- [x] Phase 1: a lead of its own (server repro: tpad graph exit 137 under 1536 MB, concat graph maxrss=125244KiB with
  4307 frames; `npx vitest run src/footage/overlay-shrink.test.ts` 22 passed)
