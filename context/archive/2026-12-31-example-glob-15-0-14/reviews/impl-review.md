# Implementation review: example-glob-15-0-14

Verdict: approved.

- The diff is two files of the example app: the override floor and four lockfile entries (`glob`, `path-scurry`, and
  the removed `lru-cache` and `minipass`). No published package, workflow, root lockfile or `ws` entry changed.
- `glob` resolves to 15.0.20, outside the ranges of alerts #77, #74, #71 and #70.
- The major step is covered by evidence: `build:cloudflare`, which runs every glob call of `@opennextjs/cloudflare`,
  completes; CI's example-app jobs settle the install and the e2e on the pull request.
- No release: nothing published moved.
