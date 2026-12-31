---
change_id: example-ws-8-23-4
title: "Move the example app's ws out of the advisories' range (issues #2164, #2166)"
status: archived
roadmap_item: null
issue: 2164
branch: claude/project-thread-lloz8u
created: 2026-12-31
updated: 2026-12-31
archived_at: 2026-12-31
---

## Intent
The example app's lockfile (`examples/next-app/package-lock.json`) no longer resolves `ws` below 8.23.4, so the
Dependabot alerts #75 (GHSA-25qv-j4h4-x525, vulnerable `>= 8.0.0, < 8.23.4`) and #73 (GHSA-w7p6-25gg-jppr,
vulnerable `>= 8.0.0, < 8.23.2`) on it close, and the security-alerts workflow closes issues #2164 and #2166.

## Context
Both issues (label `security`) were opened by `.github/workflows/security-alerts.yml`. The example app resolves
`ws` 8.21.0 (dev) only through `miniflare` (via `wrangler`), which pins it exactly (`"ws": "8.21.0"`); the newest
`miniflare` still pins a vulnerable 8.23.1. The root lockfile is handled by its own changes (issues #2161, #2162).
A parallel change moves `glob` in the same lockfile.

## Constraints
- Only the example app (`examples/next-app/package.json` overrides and its lockfile) changes, and in the lockfile
  only `ws`; no published package and the root lockfile do not move.
- No release: the example app is not published.

## Notes
- frame skipped: no product question; the advisories name the outcome.

## Done
- `examples/next-app/package.json`: `overrides.ws` is `^8.23.4`.
- `examples/next-app/package-lock.json`: `ws` resolves to 8.23.4, outside both advisories' ranges (alerts #75, #73).
- No release: the example app is not published and no published package moved.
