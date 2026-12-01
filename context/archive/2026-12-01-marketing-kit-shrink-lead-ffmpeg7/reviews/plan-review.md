# Plan review: marketing-kit-shrink-lead-ffmpeg7

Verdict: approve. The plan answers the gap that let 0.51.1 ship: the fix is measured on the ffmpeg that failed, and
CI now runs the memory test under that ffmpeg (the footage worker image) besides the static ffmpeg 6. A lead from its
own source cannot depend on the window's branch, whatever the scheduler.
