# Plan review: footage-undecodable-audio

Verdict: approve. The probe is the one place that knows the streams, so choosing the stream there and passing its
position to every builder that reads the source keeps the builders pure. Optional `audioStream` keeps hand-built probes
(an adopting app builds some for sound-only films) valid. The real-ffmpeg fixture reproduces the exact failure, so the
red-before test is the incident itself. No findings.
