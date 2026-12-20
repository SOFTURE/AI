# Plan: marketing-kit-panel-hold-ffmpeg7

## Approach
Set the film's rate (`fps=30`) after `setpts=PTS-STARTPTS` and before `tpad` in `buildPanelsPicture`'s hold chain.

## Phases
1. **Proof under ffmpeg 7.1.** CI runs `panel-motion.test.ts`'s ffmpeg block in the footage worker image; the
   existing hold test is expected red there before the fix.
2. **Test-first fix.** `panel-motion.test.ts`: a 60 fps clip held 3 s (start 0.3) in a stack span whose other panel
   steps down by boxes; a band only the held panel covers stays identical on every frame, in the draft and the
   picture (fails before: the still ends at frame 46). Then the fix, the argument expectations, CHANGELOG, 0.71.2.

## Done when
- panel-motion suite green on ffmpeg 6 locally and in the image's ffmpeg 7.1 in CI; typecheck, lint, build green;
  0.71.2 released.

## Progress
- [x] 1 Proof under ffmpeg 7.1: badf095, job 156016758133 red, "holds a panel's first frame" held frame 1 differs (0.97); the draft-vs-picture moving tests also differ under 7.1 (6 to 14)
- [x] 2 Test-first fix: the 60 fps test red before (still ends at frame 46, ffmpeg 6), green after under ffmpeg 6.1.1 and 7.1.1 (Ubuntu 25.10 container); panel-motion 41 of 41 green on ffmpeg 6
