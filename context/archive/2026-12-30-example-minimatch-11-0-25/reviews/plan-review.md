# Plan review: example-minimatch-11-0-25

Verdict: approved.

- Scope matches `change.md`: two files of the example app, no published package, no root lockfile.
- D1 (raise the override floor) is the smallest guard that keeps the alert closed; it stays inside the example app.
- The done criteria are all agent-runnable (lockfile check, idempotent re-resolve, `npm audit`, gates, CI).
- Risk: minimatch 11.0.31 is a patch line of the same major; `glob` asks `^11.0.5`, so the range holds.
