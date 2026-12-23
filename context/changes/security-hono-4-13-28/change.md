---
change_id: security-hono-4-13-28
title: "Move hono to 4.13.28 in the root lockfile (issue #1983)"
status: archived
roadmap_item: null
issue: 1983
branch: claude/project-thread-kp6k92
created: 2026-12-23
updated: 2026-12-23
archived_at: 2026-12-23
---

## Intent
The root lockfile resolves `hono` to a version outside the vulnerable range of advisory GHSA-fchq-xxfc-3c5m (fixed in
4.13.26), so Dependabot alert #67 closes and the security-alerts workflow closes issue #1983.

## Context
Issue #1983 (label `security`), opened by `.github/workflows/security-alerts.yml` for Dependabot alert #67 (low) on
`hono` in `package-lock.json`.

## Constraints
- Only `hono` moves; no other package changes version.
- Lockfile only; no published package's dependency ranges change, so no release.

## Notes
- frame skipped: no product question; the advisory names the outcome.

## Done
- `package-lock.json`: `hono` 4.13.18 to 4.13.28, outside the advisory's range, so alert #67 behind #1983 closes.
- No release: no published package's dependency ranges change.
