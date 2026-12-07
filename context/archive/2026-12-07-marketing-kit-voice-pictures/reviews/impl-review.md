# Implementation review: marketing-kit-voice-pictures

Verdict: approved (auto).

| # | Finding | Severity | Decision |
| --- | --- | --- | --- |
| 1 | The real-ffmpeg test wrote its clip into the shared work folder, and Vitest runs the tests in a random order. | Warning | Fixed: the clip has a folder of its own. |
| 2 | A stretch without a usable clip is a caller bug, so it throws instead of returning a value. | Suggestion | Kept, documented on `planVoicePictures`. |
| 3 | Plan drift: none. | — | — |
