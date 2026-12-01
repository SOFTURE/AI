# Implementation review: marketing-kit-shrink-draft-memory

Verdict: approve. The window stream now starts at the film's first frame with transparent frames, so the overlay never
queues the main branch; output frame count and the draft-vs-render comparisons are unchanged (50 browser/ffmpeg tests
pass). `eof_action=pass` still hands the whole frame back after the window. Several shrinks chain as before, each led
from frame 0. No export or API change; a patch fits.
