# Plan review: marketing-kit-local-media-containers

Verdict: approve. The tests fail today for the manifest and the concat list (the segment they name is read) and
cover every entry point the finding names. Refusing instead of remuxing keeps the cache keys; the whitelist's
detect-then-refuse behaviour means later steps see the same demuxer. The whole package suite runs because the
probe is shared by many tests.
