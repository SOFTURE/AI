# Research: example-minimatch-11-0-10

## Findings
- `examples/next-app/package-lock.json` holds one `node_modules/minimatch` entry, 11.0.9, required by
  `node_modules/glob` as `^11.0.5`; 11.0.10 (the advisory's fixed version) is inside that range and on npm.
- `examples/next-app/package.json` overrides `minimatch` to `^11.0.4`, a floor below the fixed version, so a fresh
  resolve could still land on a vulnerable release.
- The root `package-lock.json` already resolves every `minimatch` to 11.0.10; no published package changes.
- The example app is not a published package (no release); CI's example-app job installs from this lockfile.
