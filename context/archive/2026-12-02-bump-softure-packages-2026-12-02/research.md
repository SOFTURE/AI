# Research: bump-softure-packages-2026-12-02

## Findings
- `@softure-ai/skills`: lockfile, installed and newest on npm are all 0.43.0; nothing to bump.
- `npm audit`: 2 high, 0 critical, 0 moderate, 0 low.
  - `minimatch` 11.0.4 is pinned through the root `overrides` (`^11.0.4`); fixed from 11.0.8, newest in range
    11.0.10 (it raises `@isaacs/nonrecursive-glob-match` to 1.1.0).
  - `ws` 8.22.0 (transitive, one copy); fixed from 8.22.3, newest in range 8.23.1.
- Both fixes stay within the declared ranges (`npm audit fix` reports no semver-major step); no project code
  imports either package directly.

## What it means here
- Lockfile refresh plus a raised floor in the `minimatch` override, so a later install cannot resolve back to a
  vulnerable version. Nothing for the owner.
