# Implementation review: marketing-kit-panel-steps

Verdict: approved (auto).

| # | Finding | Severity | Decision |
| --- | --- | --- | --- |
| 1 | Plan drift: `overlay`'s `n` counts from 1 in ffmpeg 6.1 (probed), so every move landed a frame early in both paths alike. | Warning | Fixed: expressions read `t` times the rate with half-frame bounds; the ffmpeg cut test checks the cut on its own frame. |
| 2 | A reveal that stops short would crop the picture to its small window. | Warning | Fixed: a panel's optional `size` sets its picture; refused on a still span. |
| 3 | A still edge on an odd px was rounded to even during a step and jumped a px. | Suggestion | Fixed: an edge that does not move keeps its px. |
| 4 | The blurred canvas itself differs between the draft and the render (0.61.0, mean grey 7.4 on a still stack). | Suggestion | Out of scope: the moving tests use a colour canvas; the blur path is covered by exact filter strings. |
| 5 | Moving panels cost about twice a still span (30 s: 17 s / 400 MB against 9 s / 350 MB). | Suggestion | Accepted and documented; within the worker's limits (one job at a time). |
