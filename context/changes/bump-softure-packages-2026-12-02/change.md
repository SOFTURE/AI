---
change_id: bump-softure-packages-2026-12-02
title: "Bump minimatch and ws past their high advisories"
status: archived
roadmap_item: null
issue: null
branch: claude/project-thread-e6zspd
created: 2026-12-02
updated: 2026-12-02
archived_at: 2026-12-02
---

## Intent
The lockfile carries no dependency with a high or critical advisory: `minimatch` and `ws` move to fixed versions,
and `npx softure-skills doctor --audit` exits 0.

## Context
Nightly package-update routine (`routines/package-updates.md`). `@softure-ai/skills` 0.43.0 is the newest on npm and
already installed; the audit (step 3) finds two high advisories in transitive dependencies:
- `minimatch` 11.0.4 (vulnerable 7.4.0 - 11.0.7): GHSA-cf2h-pxjq-68xw, GHSA-c859-jr93-m5j4, GHSA-hqmv-qgp3-jx75;
- `ws` 8.22.0 (vulnerable 8.0.0 - 8.22.2): GHSA-37g9-w4hg-h9qr.

## Constraints
- No release, no tag, no deploy: this rides the next release the owner orders.

## Notes
- frame skipped: no product question; the routine names the exact outcome.

## Done
- `minimatch` 11.0.4 to 11.0.10 (override floor `^11.0.8`) and `ws` 8.22.0 to 8.23.1 in the lockfile; `npm audit`
  finds no vulnerability and `npx softure-skills doctor --audit` exits 0.
