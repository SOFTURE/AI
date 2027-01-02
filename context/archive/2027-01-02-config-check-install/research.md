# Research: config-check-install

## Why npm ci exits 0 without the package
- `reify.js`, the handler of optional failures: an optional node's promise is caught, the node goes to the trash
  list, and npm logs `log.verbose('reify', 'failed optional dependency', node.path)`. A fetch, integrity or extract failure of an
  optional node is swallowed; the summary line counts the packages actually added.
- Optional platform packages are exactly where this bites: esbuild, rollup, lightningcss, swc, sharp and others
  resolve their native binary through an optional dependency and fail at run time when it is absent.

## What the lockfile gives (lockfileVersion 2 and 3)
- `packages["node_modules/<name>"]` (or a nested `.../node_modules/<name>`): `version`, `optional`, `dev`, `os`,
  `cpu`, `libc`, and `optionalDependencies` of the dependent.
- npm's placement is node resolution: a dependency of `a/node_modules/b` is the nearest `node_modules/<name>` walking
  up from `a/node_modules/b`.
- Platform match (npm-install-checks): a list entry `!x` excludes `x`; with any positive entries the current value must
  be one of them. `libc` applies on Linux only; glibc is reported by `process.report` (`glibcVersionRuntime`).

## Options
- A: compare the lockfile's package count with the installed count. Breaks under `--omit` and for platform-skipped
  packages.
- B (chosen): for every installed package (and the root) walk its `optionalDependencies`, resolve each the way npm
  places it, keep the ones that match this platform, and require them on disk at the locked version.
- Repair: re-running `npm ci` is the app's call (its command and flags); the bin only reports.
