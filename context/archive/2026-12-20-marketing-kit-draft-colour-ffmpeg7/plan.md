# Plan: marketing-kit-draft-colour-ffmpeg7

## Approach
One `DRAFT_COLOUR_TAGS` list (`-color_primaries bt709 -color_trc bt709 -colorspace bt709`) after `-pix_fmt yuv420p`
in `getDraftOutputArgs` (one run and the join) and in `buildFootageDraftPieceArgs`.

## Phases
1. **Test-first fix.** `draft.test.ts`: the one-run output arguments carry the tags; a piece's and the join's
   arguments carry them too (red before). The panel-motion ffmpeg block is red under ffmpeg 7.1 before (5 tests,
   frame 0 to 29 differ 6 to 14) and green after. Then the fix, CI step widened to the whole panel-motion ffmpeg
   block in the footage worker image, CHANGELOG, 0.71.3.

## Done when
- draft, panel-motion, segment-frames, overlay suites green on ffmpeg 6 and the panel-motion ffmpeg block green under
  ffmpeg 7.1 locally and in CI; typecheck, lint, build green; 0.71.3 released.

## Progress
- [x] 1 Test-first fix: draft.test.ts tag tests red before, green after (47 of 47, ffmpeg 6); under ffmpeg 7.1.1 (Ubuntu 25.10 container) panel-motion's 5 draft-vs-picture tests red before (frame 0 to 29, 6.5 to 14), panel-motion 41 of 41, panels 24 of 24, segment-frames and draft green after; panels.test.ts fixtures tagged BT.709 as normalized clips are (its plain-cut check compared the converted draft with the raw shot); footage suite under ffmpeg 6: 1506 of 1507, the one failure `speech-activity` "engine's throb" is unseeded noise, passes on re-runs without this change, reported separately
