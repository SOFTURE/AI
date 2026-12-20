# Plan review: marketing-kit-draft-colour-ffmpeg7

Verdict: approve. Under ffmpeg 6 the tags only label the stream, so every frame the ffmpeg 6 suites read stays the
same; under ffmpeg 7.1 the draft converts as the picture does. A piece tagged BT.709 joined into a draft tagged
BT.709 is not converted again at the join. Readers of the draft (frame grabs for review) decode a tagged file by its
tags, as they do the render. No findings.
