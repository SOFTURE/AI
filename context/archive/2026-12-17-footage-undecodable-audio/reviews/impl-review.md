# Implementation review: footage-undecodable-audio

Verdict: approve. The diff matches the plan: one stream choice in the probe, every builder that reads the source
clip's sound maps it, silent fallback unchanged. Builders that read files the pipeline wrote keep `0:a:0` (one audio
stream by construction). `audioStream` is optional and omitted when there is no decodable stream, so stored probes and
hand-built ones keep their meaning. Tests are red before and green after, including the real-ffmpeg reproduction. No
findings.
