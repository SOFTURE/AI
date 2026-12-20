# Implementation review: marketing-kit-draft-colour-ffmpeg7

Verdict: approve. The diff matches the plan: one tag list after `-pix_fmt yuv420p` in the draft's two encoders (one
run and the join share `getDraftOutputArgs`; a piece has its own), argument tests for all three, the CI step under the
image's ffmpeg 7.1 widened to `panels.test.ts` and `panel-motion.test.ts`. `panels.test.ts`'s fixtures are tagged
BT.709 like the normalized clips the film reads; its plain-cut check otherwise compared the draft's converted luma with
the raw untagged shot. `panel-motion.test.ts` keeps untagged fixtures, so it proves the draft converts them as the
picture does under ffmpeg 7.1. No open findings.
