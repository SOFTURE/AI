# Plan review: marketing-kit-audio-fingerprint

Verdict: approved with one fix applied.

| # | Severity | Finding | Decision |
|---|----------|---------|----------|
| 1 | Warning | `runProcess` reads stdout as UTF-8 text, which would corrupt the PCM bytes before the hash. | Applied: the module spawns ffmpeg itself and hashes the raw `Buffer` chunks. |
| 2 | Suggestion | ffmpeg's stderr can be long on a broken file; keep only its tail for the error. | Applied: a bounded tail, the last three lines in the error. |
