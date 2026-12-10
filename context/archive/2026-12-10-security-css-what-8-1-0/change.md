---
change_id: security-css-what-8-1-0
title: "Move css-what to 8.1.0 in the root lockfile (issue #1712)"
status: archived
roadmap_item: null
issue: 1712
branch: claude/project-thread-293108
created: 2026-12-10
updated: 2026-12-10
archived_at: 2026-12-10
---

## Intent
The root lockfile resolves `css-what` to a version outside the vulnerable ranges of its open advisories (fixed in
8.1.0), so the Dependabot alerts close and the security-alerts workflow closes issues #1712 to #1717.

## Context
Issue #1712 (label `security`), opened by `.github/workflows/security-alerts.yml`; #1713 to #1717 are alerts on the
same package and location (`package-lock.json`) and close with the same fix.

## Constraints
- Only `css-what` moves; no other package changes version.
- Lockfile and root `package.json` only; no published package's dependency ranges change, so no release.

## Notes
- frame skipped: no product question; the advisories name the outcome.

## Done
- `package.json`: scoped override `css-select > css-what ^8.1.0`; `package-lock.json`: `css-what` 6.2.2 to 8.1.0,
  outside the advisories' range, so the alerts behind #1712 to #1717 close.
- No release: no published package's dependency ranges change.
