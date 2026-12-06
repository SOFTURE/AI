# Plan review: marketing-kit-recording-time-and-place

Verdict: approved (auto).

| # | Finding | Severity | Decision |
| --- | --- | --- | --- |
| 1 | ffmpeg copies the Apple location tags from MOV to MP4 only with `-movflags use_metadata_tags`; the probe must read the original upload, not a normalized copy. | Warning | Accepted: documented on `readFootageRecording`; the app probes the stored upload. |
| 2 | A required `recording` field would break every `FootageProbe` literal in the kit's and apps' tests. | Warning | Accepted: optional field. |
| 3 | A shared in-flight promise must not be cached when it fails, or one network blip hides a place forever. | Critical | Accepted: only found names and known misses are cached. |
| 4 | Serializing requests with a promise chain must keep going after a rejected call. | Warning | Accepted: the chain swallows into a value per call, the caller gets the result. |
