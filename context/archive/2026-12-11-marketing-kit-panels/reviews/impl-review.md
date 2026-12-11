# Implementation review: marketing-kit-panels

Verdict: approved (auto).

| # | Finding | Severity | Decision |
| --- | --- | --- | --- |
| 1 | Plan drift: none; model, layouts, checks, both drawing paths, exports, schema, docs and tests are there. | — | — |
| 2 | A border on square corners overlays an endless colour source; only the next panel overlay ends the stream. | Suggestion | Accepted: every border is followed by its panel's `shortest=1` overlay; the side_by_side ffmpeg case (border, no radius) proves 60 frames. |
| 3 | Blurring at full size would cost the most on the shared server. | Suggestion | Done: the blurred canvas is shrunk to a quarter, blurred and grown back (21 s / 388 MB measured with radius, border and blur). |
