# Plan: panel-hold-and-grow

## Approach
A hold clones the panel's first frame in front of its shot before any panel filter (one place for still and moving
spans). A grow adds a pose field (`cover`) on the exit's frames, worked out from the panel's pose when the exit starts,
and a layer that draws the frame-sized shot scaled and placed per frame, cut by the cover's window, over the panels;
the last frame is the existing full settle.

## Phases
1. **Motion and filters, test-first.** `panel-motion.test.ts`: schema, covers per frame, checks, filters, the hold's
   footage; ffmpeg cases (draft equals picture, no jump into the full frame, the still's frames).
2. **Overlays.** A grow moves the panel for `findOverlayPanelBox`.
3. **Release.** README, CHANGELOG 0.69.0, schema, version, deploy dev range.

## Done when
- New tests red before, green after; typecheck, ESLint, language gate, build, CI green; 0.69.0 released.

## Progress
- [x] 1 Motion and filters (12 new tests in `panel-motion.test.ts`, 3 with ffmpeg)
- [x] 2 Overlays (1 test in `overlay-panel.test.ts`)
- [x] 3 Release (CHANGELOG 0.69.0, version bump; published by auto-release after the merge)
