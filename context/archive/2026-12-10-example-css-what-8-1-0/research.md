# Research: example-css-what-8-1-0

## Findings
- `examples/next-app/package-lock.json` holds one `node_modules/css-what` entry, 6.2.2, required only by
  `node_modules/css-select` 5.2.2 as `^6.1.0`, reached through `node-html-parser` (the app's `@softure-ai/security` and
  `@softure-ai/seo`). As in the root (archive `2026-12-10-security-css-what-8-1-0`), no fixed 6.x release exists, so a
  scoped override is needed.
- `examples/next-app/package.json` already carries `overrides` (`@node-minify/terser`, `glob`, `minimatch`).
- The root change showed that npm keeps an existing locked entry the new override rejects, so the entry is written from
  the registry's 8.1.0 metadata and checked with `npm install --package-lock-only`, `npm ci` and `npm ls`.
- CI's example-app jobs (e2e, Workers e2e, container) install from this lockfile and exercise the app.
