# Implementation review: example-minimatch-11-0-10

Verdict: approved. The diff raises one `overrides` floor in `examples/next-app/package.json` and changes three lines of
`examples/next-app/package-lock.json` (version, `resolved`, `integrity` of `minimatch`), now 11.0.10, outside the
advisory's range. The dependency set of `minimatch` is unchanged, so nothing else moves. `npm ci --dry-run` resolves
and `npm audit --package-lock-only` no longer lists `minimatch`.
