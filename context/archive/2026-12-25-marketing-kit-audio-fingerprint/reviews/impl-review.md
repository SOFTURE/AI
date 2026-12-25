# Implementation review: marketing-kit-audio-fingerprint

Verdict: approved, no open findings.

| # | Severity | Finding | Decision |
|---|----------|---------|----------|
| 1 | Suggestion | A file whose decode yields no samples would hash the empty input to a fingerprint shared by every silent failure. | Applied: zero decoded bytes answer `unreadable`. |
| 2 | Suggestion | The decode determinism depends on the ffmpeg build; the recipe prefix does not name the ffmpeg version. | Accepted as is: an app computes both sides on its own worker's ffmpeg; documented in the CHANGELOG as an identity of the sound, not a similarity measure. |
