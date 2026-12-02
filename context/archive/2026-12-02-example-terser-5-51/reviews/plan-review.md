# Plan review: example-terser-5-51

Verdict: approved. The exact pin in `@node-minify/terser` rules out a lockfile-only move, and no upstream release in
range lifts it, so an override is required; scoping it to the parent keeps the blast radius to one edge. A patch-level
move within the 5.x line of a build-time minifier needs no new test; the example-app CI job (install, build, tests)
is the evidence.
