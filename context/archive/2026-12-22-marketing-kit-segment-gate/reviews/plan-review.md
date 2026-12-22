# Plan review: marketing-kit-segment-gate

Verdict: approve. The gate is an optional field of an optional level, so every existing cut reads and renders as
before. Each behaviour has an exact or measured test against real ffmpeg; the measuring passes reuse the level's
scratch file and remove it. No new dependency.
