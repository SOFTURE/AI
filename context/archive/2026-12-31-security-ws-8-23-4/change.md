---
change_id: security-ws-8-23-4
title: "Move ws to 8.23.4 or later in the root lockfile (issues #2161, #2162)"
status: archived
roadmap_item: null
issue: 2161
branch: claude/project-thread-lldzvo
created: 2026-12-31
updated: 2026-12-31
archived_at: 2026-12-31
---

## Intent
The root lockfile resolves `ws` to a version outside the vulnerable range of advisories GHSA-8862-65x6-997w and
GHSA-25qv-j4h4-x525 (both fixed in 8.23.4), so Dependabot alerts #79 and #78 close and the security-alerts workflow
closes issues #2161 and #2162.

## Context
Issues #2161 and #2162 (label `security`), opened by `.github/workflows/security-alerts.yml` for `package-lock.json`.
The nightly package run moved `ws` from 8.23.1 to 8.23.2 earlier today (PR #2160) for two other advisories; 8.23.2 is
still inside the range of these two.

## Constraints
- Root `package-lock.json` only; only the `ws` entry moves.
- No published package's dependency ranges change, so no release.

## Notes
- frame skipped: no product question; the advisories name the outcome.

## Done
- `package-lock.json`: `ws` 8.23.2 to 8.23.4, outside the range of GHSA-8862-65x6-997w and GHSA-25qv-j4h4-x525,
  so the alerts behind #2161 and #2162 close.
- No release: no published package's dependency ranges change.
