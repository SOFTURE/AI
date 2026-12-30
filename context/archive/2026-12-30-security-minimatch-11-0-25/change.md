---
change_id: security-minimatch-11-0-25
title: "Move minimatch to 11.0.25 or later in the root lockfile (issue #2155)"
status: archived
roadmap_item: null
issue: 2155
branch: claude/project-thread-u2h7au
created: 2026-12-30
updated: 2026-12-30
archived_at: 2026-12-30
---

## Intent
The root lockfile resolves `minimatch` to a version outside the vulnerable range of advisory GHSA-p9q2-3w37-w9wr
(fixed in 11.0.25), so Dependabot alert #68 closes and the security-alerts workflow closes issue #2155.

## Context
Issue #2155 (label `security`), opened by `.github/workflows/security-alerts.yml` for `package-lock.json`. The same
advisory on `examples/next-app/package-lock.json` is issue #2154, carried in a change of its own.

## Constraints
- Root `package.json` and `package-lock.json` only; `examples/next-app` is out of scope (#2154).
- Only `minimatch` and the dependencies its new version requires move.
- No published package's dependency ranges change, so no release.

## Notes
- frame skipped: no product question; the advisory names the outcome.

## Done
- `package.json`: root override `minimatch` `^11.0.8` to `^11.0.25`; `package-lock.json`: `minimatch` 11.0.10 to
  11.0.31 (with `brace-expansion` 5.1.6 and `@isaacs/nonrecursive-glob-match` 1.1.14), outside the advisory's range,
  so the alert behind #2155 closes.
- No release: no published package's dependency ranges change.
