# Implementation review: marketing-kit-sound-map

Verdict: approved (auto).

| # | Finding | Severity | Decision |
| --- | --- | --- | --- |
| 1 | The real-ffmpeg test wrote its file into the work folder whose emptiness the other tests check, in a random order. | Warning | Fixed: the file has a folder of its own. |
| 2 | Alternating beat lengths (a swung or wandering tempo) cancelled the autocorrelation at the beat's lag. | Warning | Fixed: the onset strength is smoothed over 40 ms before the autocorrelation; tested. |
| 3 | Plan drift: none. | — | — |
