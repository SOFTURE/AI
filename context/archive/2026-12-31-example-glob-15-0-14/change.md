---
change_id: example-glob-15-0-14
title: "Move the example app's glob out of every open glob advisory (issues #2163, #2165, #2167, #2168)"
status: archived
roadmap_item: null
issue: 2163
branch: claude/project-thread-chi2jk
created: 2026-12-31
updated: 2026-12-31
archived_at: 2026-12-31
---

## Intent
The example app's lockfile (`examples/next-app/package-lock.json`) no longer resolves `glob` inside any open glob
advisory, so Dependabot alerts #77 (GHSA-w4g8-mp59-hhc3, fixed in 15.0.14), #74 (GHSA-ph72-6qx5-m2gq, fixed in
15.0.5), #71 (GHSA-c2rc-mfgr-7g6v, fixed in 14.0.9) and #70 (GHSA-hp5p-9wvv-f553, fixed in 14.0.8) close and the
security-alerts workflow closes issues #2163, #2165, #2167 and #2168.

## Context
The four issues (label `security`) were opened by `.github/workflows/security-alerts.yml`. The example app resolves
`glob` 14.0.6 through its `overrides` entry `"glob": "^14.0.2"`; its only consumer is `@opennextjs/cloudflare`
(`^14.0.6`). Alert #77 has no fix on the 14.x line, so the floor moves to 15.0.14. A parallel change moves `ws` in the
same lockfile (issue #2164).

## Constraints
- Only the example app (`examples/next-app/package.json` override floor and its lockfile) changes; no published
  package and the root lockfile do not move. `ws` is left to its own change.
- No release: the example app is not published.

## Notes
- frame skipped: no product question; the advisories name the outcome.

## Done
- `examples/next-app/package.json`: the `glob` override floor is `^15.0.14`.
- `examples/next-app/package-lock.json`: `glob` resolves to 15.0.20 (with `path-scurry` 4.1.8; `lru-cache` and
  `minipass` dropped), outside the ranges of Dependabot alerts #77, #74, #71 and #70.
- No release: the example app is not published and no published package moved.
