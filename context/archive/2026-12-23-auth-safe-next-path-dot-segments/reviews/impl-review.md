# Implementation review: auth-safe-next-path-dot-segments

Verdict: approve. The raw and the normalised path share one rule (`isNetworkPath`), so a dot segment, plain or
percent-encoded, can no longer turn a same-origin path into `//host`; the existing dot-segment case on the app still
normalises. No API change; CHANGELOG entry under Unreleased for the coordinator's release.
