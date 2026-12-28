# Plan: marketing-kit-cover-grid-window

## Approach
The grid window is the centre 3:4 of the frame. With `fit: "grid"` (the default) the photo is scaled to cover that
window, not the whole frame, and placed so the focus point stays inside the window (a margin of a tenth of its
height), as near as allowed to where the frame-filling crop would put it; where the photo then leaves a band of the
frame bare (an upright 3:4 photo: 240 rows at the top and the bottom), the same photo filling the frame and blurred
stands behind it. The low text block is anchored by its head on a fixed row (the row a kicker and a two-line title at
the largest type end at today's foot), and moved up only when the drawn block would end below that foot.

## Decisions (auto)
- D1 One size for every network: Instagram and TikTok cut the same centre 3:4 from the 9:16 cover; YouTube Shorts
  shows its own frame (a custom cover reaches only the 16:9 thumbnail). No per-network files.
- D2 Blurred backdrop of the same photo, not a solid colour or a mirrored edge: it continues the photo's colours in
  the full 9:16 view (the Reels tab), the usual look of a fitted photo.
- D3 `fit: "frame"` keeps the old crop for an app that wants it; the default is `grid`, since every network's grid is
  3:4 now.
- D4 Only `lower` changes its anchor: `top` and `upper` are already head-anchored, `middle` stays centred (no owner
  ask), an offset is the caller's own row.
- D5 Minor 0.84.0 (covers change); deploy's range gets `^0.84.0`.

## Phase 1 (tests first)
- `tests/og/photo-cover.test.ts`: `getCoverGridWindow` of 1080×1920 is rows 240 to 1680; `getGridCoverCrop` of an
  upright 3:4 photo fills exactly the window, of a 9:16 photo with focus y 0.88 keeps the focus inside the window and
  of one with focus y 0.5 covers the whole frame; with `fit: "frame"` the crop equals `getCoverCrop`; a kicker-title
  cover at `lower` with a one-line and a two-line title draws both kickers at the same top row; a title on five lines
  still fits and ends no lower than the foot; on an upright 3:4 photo the drawn cover's rows 0 to 239 are the blurred
  backdrop (not the shade), and the focus point lies inside the window.

## Phase 2 (implementation)
- Geometry, crop, `fit`, backdrop, low anchor; exports; README "Photo cover"; CHANGELOG 0.84.0; version; deploy range.
- Done when: og tests, typecheck, ESLint, the language gate green; a few covers drawn and looked at (upright 3:4 with
  focus low, 9:16, one- and two-line titles low and top) and the cost of one cover measured, both on Progress.

## Progress
- [x] Phase 1: `tests/og/photo-cover.test.ts` "the profile grid" (8 tests: window, crops, backdrop pixels, focus,
  fit frame, one row for one- and two-line blocks, taller blocks moved up to row 1547); the old crop and focus tests
  pinned to `fit: "frame"`; the kicker test now asserts one head row; the memory test counts the backdrop drawing
  (135×240). Red before phase 2 (`getCoverGridWindow` missing; low block tops 1180/1105).
- [x] Phase 2: geometry, `getGridCoverCrop`, `fit`, backdrop (edge strips stretched, JS box blur at 135×240, no dark
  edges), low anchor (`LOWER_BLOCK_ROOM` 335, `LOWER_FOOT_REACH` 32); exports in `/og`, `/og/info`, root; README,
  CHANGELOG 0.84.0, version, deploy range `^0.84.0`. `npx vitest run tools/marketing-kit/tests/og`: 15 files, 285
  passed; `tsc -p tools/marketing-kit` and ESLint on `src/og` and `tests/og` clean; language gate clean.
  Looked at (scratch renders, not committed): upright 3:4, 4:3 and 9:16 photos with focus y 0.88 and a real photo,
  `grid` vs `frame`: the whole 3:4 photo inside rows 240 to 1680, the bands a soft continuation of the edge; kicker
  tops at row 1180 for one- and two-line titles (Montserrat ExtraBold: bottoms 1393 to 1511). Cost of one cover
  (kicker-title, tone auto, 4 CPUs): grid 500 to 720 ms, frame 350 to 590 ms (the backdrop and its blur about 100 ms).
