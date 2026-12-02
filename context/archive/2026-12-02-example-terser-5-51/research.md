# Research: example-terser-5-51

## Findings
- `examples/next-app/package-lock.json` holds one `node_modules/terser` entry, 5.46.0 (dev), required only by
  `node_modules/@node-minify/terser` 10.5.0 as the exact version `5.46.0`.
- `@node-minify/terser` is reached through `@opennextjs/aws` (`^10.5.0`), itself a dependency of
  `@opennextjs/cloudflare`. The newest `@node-minify/terser` in the 10.x line is 10.5.0; 11.x needs Node >= 22 and is
  outside `@opennextjs/aws`'s range, and the newest `@opennextjs/aws` (4.2.1) still asks for `^10.5.0`. No upstream
  release lifts the pin, so a lockfile-only update cannot reach a fixed `terser`.
- npm `overrides` scoped to the parent (`"@node-minify/terser": { "terser": "^5.51.3" }`) moves only that edge.
  `npm install --package-lock-only` with it changes exactly the version, `resolved` and `integrity` lines of the
  `terser` entry (5.46.0 to 5.51.4); its dependency set is unchanged, so no other package moves.
- The example app already uses `overrides` (`glob`, `minimatch`) for the same purpose.
- `npm audit --package-lock-only` in the example app also reports an unrelated `ws` advisory (via `miniflare`);
  it is outside this change and has no alert issue yet.
- The example app is not a published package (no release); CI's example-app job installs from this lockfile.
