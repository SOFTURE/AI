# Plan review: marketing-kit-audio-recording-probe

Verdict: approved (auto).

| # | Finding | Severity | Decision |
| --- | --- | --- | --- |
| 1 | A MediaRecorder WebM has no duration in its header: a probe that requires one would refuse every Chrome take. | Critical | Accepted: the duration is optional in the probe and taken from the decoded windows. |
| 2 | Collecting ffmpeg's stderr for a long take holds thousands of window lines in memory. | Warning | Accepted: the reader takes lines as they come and keeps only the levels and the last lines. |
| 3 | An MP3 with album art has a video stream; refusing it as a video would be wrong. | Warning | Accepted: `attached_pic` streams are not pictures. |
| 4 | Digital silence prints `-inf` RMS and would make the noise floor undefined. | Warning | Accepted: silent windows count at -120 dBFS. |
