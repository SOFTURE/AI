# Plan review: marketing-kit-panels

Verdict: approved (auto).

| # | Finding | Severity | Decision |
| --- | --- | --- | --- |
| 1 | Routing the split screen through the panels' crop chain would change its filter strings and every split fixture. | Warning | Accepted: the split keeps its own chain and `vstack`; only its band heights come from `getSplitBoxes`, which returns the same values (its tests unchanged). |
| 2 | An infinite `color` canvas or looped mask could make a run endless. | Warning | Accepted: every `overlay` and `alphamerge` uses `shortest=1`; the ffmpeg tests assert exact frame counts. |
