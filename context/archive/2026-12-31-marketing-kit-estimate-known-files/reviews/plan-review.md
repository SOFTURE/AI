# Plan review: marketing-kit-estimate-known-files

Verdict: approve.

- The equality test compares against the probing path on the same file, so a drift between the two fails it.
- "No process" is proven by an input ffprobe cannot read, not by a timer.
- Each fact alone: a caller with only the length (a clip stored without a hash) still saves the probe.
- The facts are trusted, by contract; the docs must say they belong to the exact file and name the fallback.
