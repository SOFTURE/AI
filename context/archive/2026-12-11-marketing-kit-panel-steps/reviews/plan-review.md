# Plan review: marketing-kit-panel-steps

Verdict: approved (auto).

| # | Finding | Severity | Decision |
| --- | --- | --- | --- |
| 1 | `crop` and `scale` sizes are fixed per stream; a growing window cannot be a crop. | Critical | Accepted: an alpha mask of the picture's size, its plates moved by `overlay` per frame. |
| 2 | Gray from a `color` source is 16, so a hidden window would ghost. | Warning | Accepted: plates are one-frame `geq` sources (0, 255) looped, as the rounded mask. |
| 3 | Per-frame expressions need the segment's frame the same in every stream. | Warning | Accepted: expressions use `t` times the rate with half-frame bounds; implementation found `overlay`'s `n` counts from 1 in ffmpeg 6.1, `t` from 0 (every stream starts at pts 0). |
| 4 | Long expressions could pass the 128 KiB argument limit. | Suggestion | Accepted: runs of equal values are merged, single frames use `eq`; at most 12 steps of 12 frames and one exit stay far below. |
