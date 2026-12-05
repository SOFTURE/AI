---
change_id: example-minimatch-11-0-10
title: "Move the example app's minimatch to 11.0.10 (issue #1671)"
status: archived
roadmap_item: null
issue: 1671
branch: claude/project-thread-jk7t46
created: 2026-12-05
updated: 2026-12-05
archived_at: 2026-12-05
---

## Intent
The example app's lockfile (`examples/next-app/package-lock.json`) resolves `minimatch` to a version outside the range
of advisory GHSA-3924-r96c-gp9w (fixed in 11.0.10), so Dependabot alert #53 closes and the security-alerts workflow
closes issue #1671.

## Context
Issue #1671 (label `security`), opened by `.github/workflows/security-alerts.yml`. The example app keeps a lockfile of
its own with `minimatch` 11.0.9, reached through `glob`; its `package.json` already overrides `minimatch` to `^11.0.4`.
The root lockfile already has 11.0.10.

## Constraints
- Only `minimatch` moves; no other package changes version.
- No release: the example app is not published.

## Notes
- frame skipped: no product question; the advisory names the outcome.

## Done
- `examples/next-app/package.json`: `minimatch` override floor `^11.0.4` to `^11.0.10`;
  `examples/next-app/package-lock.json`: `minimatch` 11.0.9 to 11.0.10, outside GHSA-3924-r96c-gp9w.
- No release: the example app is not published.
