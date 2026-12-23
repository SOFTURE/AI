# Research: example-domutils-4-1-2

## Findings
- `examples/next-app/package-lock.json` holds one `node_modules/domutils`, 3.2.2, required by `css-select` 5.2.2
  (`^3.0.1`), which `node-html-parser` 9.0.6 and 6.1.13 (under `node-html-markdown` 2.0.0) require.
- Those parents come from stale entries of the packed workspace packages: the lockfile records
  `@softure-ai/security` 0.2.5 and `@softure-ai/seo` 0.2.0, which depended on `node-html-parser`. Today both depend on
  `css-select` ^7.0.0 and `domutils` ^4.1.2 directly (`modules/security/package.json`, `modules/seo/package.json`), and
  no package of the app needs `node-html-parser` or `node-html-markdown` any more.
- `.npmrc` sets `install-links`, so the `file:` dependencies are packed copies whose dependency lists are written into
  the lockfile. `npm install --package-lock-only` keeps those entries as locked, so it does not refresh them; dropping
  the `node_modules/@softure-ai/*` entries and re-running it re-reads the current manifests.
- No override is needed: no fixed 3.x release of `domutils` exists, but nothing in the refreshed tree asks for 3.x.
- CI's example-app jobs (e2e, Workers e2e, container) install from this lockfile and exercise the app.
