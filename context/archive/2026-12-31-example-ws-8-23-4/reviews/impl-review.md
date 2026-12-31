# Implementation review: example-ws-8-23-4

Verdict: approved.

- The diff is two files of the example app: one override line and one lockfile entry (`ws`). No published package,
  workflow or root lockfile changed.
- `ws` resolves to 8.23.4, outside GHSA-25qv-j4h4-x525 (`< 8.23.4`) and GHSA-w7p6-25gg-jppr (`< 8.23.2`).
- The re-resolve is idempotent and the gates recorded under Progress are green; CI's example-app jobs settle the
  install on the pull request.
- No release: nothing published moved.
