# Plan review: marketing-kit-segment-level

Verdict: approve. The level is an optional EDL field, so every existing cut reads and renders as before (no level, no
filter). Every behaviour has an exact or measured test against real ffmpeg; the measuring passes write scratch files
in the build folder and remove them. No new dependency.
