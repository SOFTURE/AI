# Research: security-minimatch-11-0-25

## Findings
- The root `package-lock.json` holds one `node_modules/minimatch` entry, 11.0.10 (`devOptional`), inside the
  advisory's range `>= 11.0.0, < 11.0.25`. It is pinned by the root override `"minimatch": "^11.0.8"` (added for an
  earlier alert), so a plain lockfile refresh keeps 11.0.10.
- Consumers (`npm ls minimatch`): `eslint` 10.17.0, `@eslint/config-array` 0.23.7 and
  `@typescript-eslint/typescript-estree` 8.77.0. All are development tooling of this repository; no workspace source
  imports `minimatch`.
- The latest 11.x is 11.0.31; it requires `brace-expansion ^5.1.6` and `@isaacs/nonrecursive-glob-match ^1.1.14`
  (the lockfile has 5.0.12 and 1.1.0), both used only by `minimatch`. Engines are unchanged (`node 20 || >=22`).
- Root `overrides` only shape this repository's install; no published package's `dependencies` or
  `peerDependencies` changes, so no release.
