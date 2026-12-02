# Plan review: marketing-kit-frame-aligned-segments

Verdict: approved (auto).

| # | Finding | Severity | Decision |
| --- | --- | --- | --- |
| 1 | A set at `round(frame / 30, 3)` can land after the frame (197/30 = 6.56667 -> 6.567) and apply a frame late. | Critical | Accepted: the plan floors to the millisecond (`getFrameTime`). |
| 2 | The draft's zoom over `round(length x 30)` frames and the render's tween over the segment's seconds differ by at most a frame; out of scope beyond using `frames`. | Suggestion | Accepted as planned. |
| 3 | Overlays (captions, punch-ins, shrink) keep their own second times; they are not segment starts. | Suggestion | No change. |
| 4 | The ffmpeg 7.1 behaviour differs from 6.1 (#1057, 0.51.2): the alignment test must also run in the worker image. | Warning | Accepted: CI footage-image step plus a run on the app's worker. |
