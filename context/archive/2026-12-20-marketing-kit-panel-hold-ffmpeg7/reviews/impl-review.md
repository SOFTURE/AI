# Implementation review: marketing-kit-panel-hold-ffmpeg7

Verdict: approve. The diff matches the plan: one `fps` stage in the hold chain, the two argument expectations, one
ffmpeg test that fails without the fix (ffmpeg 6, 60 fps clip) and the existing hold test that failed under the
image's ffmpeg 7.1 (CI job 156016758133 on badf095). A 30 fps clip under ffmpeg 6 draws the same frames as before
(41 of 41 green). The CI step under 7.1 runs only the hold test; the draft-vs-picture offset under 7.1 is recorded in
change.md as a separate gap. No open findings.
