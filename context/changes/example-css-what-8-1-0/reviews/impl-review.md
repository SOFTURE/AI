# Implementation review: example-css-what-8-1-0

Verdict: approved. The diff adds one scoped `overrides` entry in `examples/next-app/package.json` and changes four lines
of its lockfile (version, `resolved`, `integrity`, `engines` of `css-what`), now 8.1.0. Nothing else moves, the
lockfile is stable under `npm install --package-lock-only`, `npm ci` installs it and `npm ls` reports the override as
valid. The example-app CI jobs are the run evidence.
