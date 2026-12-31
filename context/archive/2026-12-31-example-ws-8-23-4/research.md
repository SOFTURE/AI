# Research: example-ws-8-23-4

## Findings
- `examples/next-app/package-lock.json` holds one `node_modules/ws` entry, 8.21.0 (dev), required only by
  `miniflare` 5.20261116.0-beta with an exact pin (`"ws": "8.21.0"`).
- `miniflare@latest` (5.20261217.1) pins `ws` 8.23.1, still inside both advisories' ranges, so a `wrangler` bump
  does not fix it.
- The newest `ws` on the registry is 8.23.4, the fixed version of GHSA-25qv-j4h4-x525; it is also past 8.23.2, the
  fixed version of GHSA-w7p6-25gg-jppr. One version covers both alerts.
- The example app already moves transitive dependencies through `overrides` (`glob`, `minimatch`, `terser`,
  `css-what`). Precedent PR #2156 (minimatch, same lockfile) raised an override floor, said `Refs #N` and released
  nothing.

## Options
1. Bump `wrangler`/`miniflare`: no release of either has a fixed `ws`.
2. Add `overrides.ws: "^8.23.4"` and re-resolve the lockfile: an exact pin is replaced by npm overrides; same major,
  so `miniflare`'s use of the API holds.

Recommended: option 2.
