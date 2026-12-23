# Implementation review: example-domutils-4-1-2

Verdict: approved. The diff touches only `examples/next-app/package-lock.json`. It drops entries no package of the app
asks for any more (`node-html-parser`, `node-html-markdown`, `css-select` 5, `domutils` 3.2.2 and their leaves) and
records the current dependencies of the packed `security` and `seo` packages, whose `domutils` is 4.1.2. The
third-party moves (OpenTelemetry, Playwright 1.66.1, markdown-it) stay inside the packages' own ranges, and Playwright
now matches the root lockfile. The lockfile is stable under `npm install --package-lock-only`, `npm ci` installs it,
`npm ls` is clean and the app type-checks. The example-app CI jobs are the run evidence.
