# Research: example-minimatch-11-0-25

## Findings
- `examples/next-app/package-lock.json` holds one `node_modules/minimatch` entry, 11.0.10 (dev), required by `glob`
  (`^11.0.5`). The app's `package.json` pins it through `overrides.minimatch: "^11.0.10"`.
- The newest 11.x on the registry is 11.0.31; it asks for `@isaacs/nonrecursive-glob-match ^1.1.14` and
  `brace-expansion ^5.1.6`, both already in the lockfile at older versions.
- Precedent: PR #1994 (domutils in the same lockfile) changed only that lockfile, referenced the issues with `Refs`
  rather than `Closes`, and released nothing, since the security-alerts workflow closes the issue once the alert is
  fixed.
- `tests/repo/published-overrides.test.ts` checks published packages' overrides, not the example app.

## Options
1. Refresh the lockfile only: `^11.0.10` already allows 11.0.31, but the override floor would still admit a
   vulnerable version on a later re-resolve.
2. Raise the override floor to `^11.0.25` and re-resolve the lockfile: the alert closes and cannot come back from
   this app's own range.

Recommended: option 2.
