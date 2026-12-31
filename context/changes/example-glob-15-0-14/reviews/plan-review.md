# Plan review: example-glob-15-0-14

Verdict: approved.

- Scope matches `change.md`: two files of the example app, no published package, no root lockfile, no `ws`.
- D1 crosses the consumer's declared major; research checked every glob call of `@opennextjs/cloudflare` 1.21.1
  against glob 15's breaking changes, and the plan runs `build:cloudflare` as the evidence.
- The done criteria are all agent-runnable (lockfile check, idempotent re-resolve, `npm audit`, the Cloudflare build,
  gates, CI).
