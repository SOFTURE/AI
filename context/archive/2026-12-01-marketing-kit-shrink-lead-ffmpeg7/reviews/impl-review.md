# Implementation review: marketing-kit-shrink-lead-ffmpeg7

Verdict: approve. The lead now comes from a `color` source of its own, trimmed to the window's first frame and joined
to the window by `concat`; it no longer waits for the window's branch, so the overlay holds no frames under ffmpeg 7.1
(96 MB on a 110 s film, 125 MB on a production-shaped graph of 4307 frames) and stays flat under ffmpeg 6. `setsar=1`
on both concat inputs keeps their parameters equal. A shrink from frame 0 keeps the window alone. The output frame
count and the draft-vs-render comparisons are unchanged (22 unit tests, 50 pixel tests pass). CI now runs the memory
test inside the footage worker image (ffmpeg 7.1) besides the static ffmpeg 6, which is the gap that let 0.51.1 ship.
No export or API change; a patch fits.
