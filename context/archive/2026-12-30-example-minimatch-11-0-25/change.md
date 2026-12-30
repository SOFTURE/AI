---
change_id: example-minimatch-11-0-25
title: "Move the example app's minimatch out of the advisory's range (issue #2154)"
status: archived
roadmap_item: null
issue: 2154
branch: claude/project-thread-tocgqb
created: 2026-12-30
updated: 2026-12-30
archived_at: 2026-12-30
---

## Intent
The example app's lockfile (`examples/next-app/package-lock.json`) no longer resolves `minimatch` below 11.0.25, so
the Dependabot alert #69 on it (GHSA-p9q2-3w37-w9wr, vulnerable `>= 11.0.0, < 11.0.25`, fixed in 11.0.25) closes and
the security-alerts workflow closes issue #2154.

## Context
Issue #2154 (label `security`) was opened by `.github/workflows/security-alerts.yml`. The example app resolves
`minimatch` 11.0.10 through its `overrides` entry `"minimatch": "^11.0.10"`. The root lockfile is handled by its own
change (issue #2155).

## Constraints
- Only the example app (`examples/next-app/package.json` override floor and its lockfile) changes; no published
  package and the root lockfile do not move.
- No release: the example app is not published.

## Notes
- frame skipped: no product question; the advisory names the outcome.

## Done
- `examples/next-app/package.json`: the `minimatch` override floor is `^11.0.25`.
- `examples/next-app/package-lock.json`: `minimatch` resolves to 11.0.31 (with `@isaacs/nonrecursive-glob-match`
  1.1.14 and `brace-expansion` 5.1.6), outside the advisory's range.
- No release: the example app is not published and no published package moved.
