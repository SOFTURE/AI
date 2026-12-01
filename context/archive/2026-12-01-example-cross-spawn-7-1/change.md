---
change_id: example-cross-spawn-7-1
title: "Move the example app's cross-spawn to 7.1.2 (issue #1585)"
status: archived
roadmap_item: null
issue: 1585
branch: claude/project-thread-f2ojp5
created: 2026-12-01
updated: 2026-12-01
archived_at: 2026-12-01
---

## Intent
The example app's lockfile (`examples/next-app/package-lock.json`) resolves `cross-spawn` to a version outside the
range of advisory GHSA-ghv9-86vm-4v8m (fixed in 7.1.0), so Dependabot alert #45 closes and the security-alerts
workflow closes issue #1585.

## Context
Issue #1585 (labels `security`), opened by `.github/workflows/security-alerts.yml`. The root lockfile already moved
`cross-spawn` to 7.1.2 in PR #1583; the example app keeps a lockfile of its own, still on 7.0.6, reached through
`@ai-sdk/mcp` (`cross-spawn: ^7.0.6`).

## Constraints
- Lockfile only: no manifest change, no override, no other package moves.
- No release: the example app is not published.

## Notes
- frame skipped: no product question; the advisory names the outcome.

## Done
- `examples/next-app/package-lock.json`: `cross-spawn` 7.0.6 to 7.1.2 (lockfile only, within `@ai-sdk/mcp`'s
  `^7.0.6`), outside GHSA-ghv9-86vm-4v8m; `npm audit --package-lock-only` in the example app finds 0 vulnerabilities.
- No release: the example app is not published.
