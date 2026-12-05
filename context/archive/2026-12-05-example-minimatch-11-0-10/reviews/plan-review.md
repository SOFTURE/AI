# Plan review: example-minimatch-11-0-10

Verdict: approved. The fixed version is inside the existing ranges, so raising the override floor and refreshing the
lockfile is the smallest change that closes the alert and keeps it closed. A patch-level move of a glob matcher in a
dev-time path needs no new test; the example-app CI job (install, build, tests) is the evidence.
