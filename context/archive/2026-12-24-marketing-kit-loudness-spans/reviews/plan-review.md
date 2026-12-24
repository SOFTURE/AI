# Plan review: marketing-kit-loudness-spans

Verdict: approved with one fix applied.

| # | Severity | Finding | Decision |
|---|----------|---------|----------|
| 1 | Warning | The `aselect` expression's commas must stay inside single quotes in the filter graph, or ffmpeg splits the filter at them. | Applied: the expression is quoted; the ffmpeg test runs the two-span pass for real. |
| 2 | Suggestion | `resolveSegmentLevels` calls `measureSoundLoudness` with `span` only: no change needed. | Noted. |
