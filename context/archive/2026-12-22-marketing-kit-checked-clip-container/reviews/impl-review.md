# Implementation review: marketing-kit-checked-clip-container

Verdict: approve. The copy is opened only through the whitelisted ffprobe and ffmpeg calls; a manifest, a concat
list and a playlist saved under a video name fail as `input` and leave nothing behind, also through `prepareFootage`.
The rewritten file comes from ffmpeg's own muxer, so later steps need no arguments of their own. MOV keeps its
container (rotation, QuickTime tags) and the creation time is passed on explicitly, as ffmpeg drops it; WebM is
written as Matroska. The `-checked` name keeps an earlier unchecked copy from being reused. The https-to-http
redirect refusal and the `fetch` documentation are in.
