---
change_id: example-css-what-8-1-0
title: "Move the example app's css-what to 8.1.0 (issue #1715)"
status: archived
roadmap_item: null
issue: 1715
branch: claude/project-thread-293108
created: 2026-12-10
updated: 2026-12-10
archived_at: 2026-12-10
---

## Intent
The example app's lockfile (`examples/next-app/package-lock.json`) resolves `css-what` outside the vulnerable ranges of
its open advisories (fixed in 8.1.0), so the remaining Dependabot alerts close and the security-alerts workflow closes
issues #1715, #1716 and #1717.

## Context
Issues #1715 to #1717 (label `security`), opened by `.github/workflows/security-alerts.yml`, are the same advisories as
#1712 to #1714 on the example app's own lockfile. The root lockfile moved in `security-css-what-8-1-0` (PR #1718).

## Constraints
- Only `css-what` moves; no other package changes version.
- No release: the example app is not published.

## Notes
- frame skipped: no product question; the advisories name the outcome.

## Done
- `examples/next-app/package.json`: scoped override `css-select > css-what ^8.1.0`;
  `examples/next-app/package-lock.json`: `css-what` 6.2.2 to 8.1.0, outside the advisories' range.
- No release: the example app is not published.
