# Implementation review: example-minimatch-11-0-25

Verdict: approved.

- The diff is two files of the example app: the override floor and three lockfile entries (`minimatch` and the two
  packages it asks for). No published package, workflow or root lockfile changed.
- `minimatch` resolves to 11.0.31, outside GHSA-p9q2-3w37-w9wr's range (`>= 11.0.0, < 11.0.25`).
- The re-resolve is idempotent and the gates recorded under Progress are green; CI's example-app jobs settle the
  install on the pull request.
- No release: nothing published moved.
