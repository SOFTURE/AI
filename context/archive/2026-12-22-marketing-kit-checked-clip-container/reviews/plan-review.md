# Plan review: marketing-kit-checked-clip-container

Verdict: approve. Each crafted input from the finding gets a test against real ffmpeg, and the pipeline test proves
the copy never reaches the later steps unchecked. The new name keeps an earlier unchecked copy from being reused.
Rotation and recording tags are the risk of a rewrite: `mov` to `mov` with `use_metadata_tags` keeps them, and the
test checks the creation time. No new dependency.
