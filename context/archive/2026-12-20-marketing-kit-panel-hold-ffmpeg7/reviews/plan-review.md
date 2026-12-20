# Plan review: marketing-kit-panel-hold-ffmpeg7

Verdict: approve. `fps=30` on a stream already at 30 fps passes every frame through, so a held 30 fps clip under
ffmpeg 6 draws the same frames; the clone count stays `getHoldFrames`, the frames the EDL check counts. The CI step
reuses the image the job already builds. No findings.
