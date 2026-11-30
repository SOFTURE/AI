# Plan review: guarded-fetch-and-server-options

Verdict: approve. The options function stays out of the measurement, so the per-account read never runs for
`toolListVersion` and the version stays the same as with fixed options; the only constraint (options must not change
the tool list) is documented. The guarded fetch keeps the security property where it matters: on Node the check sits
in the socket's lookup, and the keep-alive agents are private to the fetch, so every pooled socket was checked; the
global agent is never used. On Workers the check-first path matches the existing guarded requests. `Agent` is only
constructed on Node, and imported as a namespace, so a Workers bundle links even if its `node:http` lacks `Agent`.
Tests cover both paths red first. Patch versions keep dependents' ranges.
