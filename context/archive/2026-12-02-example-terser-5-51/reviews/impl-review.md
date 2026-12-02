# Implementation review: example-terser-5-51

Verdict: approved. The diff adds one scoped `overrides` entry to `examples/next-app/package.json` and changes three
lines of `examples/next-app/package-lock.json` (version, `resolved`, `integrity` of `terser`), now 5.51.4, outside the
advisory's range. The dependency set of `terser` is unchanged, so nothing else moves. `npm ci --dry-run` resolves and
`npm audit --package-lock-only` no longer lists `terser`. The override is scoped to the one pinned edge and can be
removed once an in-range `@node-minify/terser` release pins a fixed `terser`.
