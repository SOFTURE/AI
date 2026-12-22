# Implementation review: seo-site-path-space

Verdict: approve. `isSitePath` refuses below 0x20 instead of up to it, so only the space comes back; the hints and the
`buildCanonicalUrl` error no longer mention spaces. The new test and the existing refusal list cover both sides.
