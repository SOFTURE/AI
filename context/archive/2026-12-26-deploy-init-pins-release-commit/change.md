---
change_id: deploy-init-pins-release-commit
title: "deploy: init pins the callers to the release tag's commit by default, master only on request"
status: archived
roadmap_item: null
issue: null
branch: claude/project-thread-4p1dga
created: 2026-12-26
updated: 2026-12-26
archived_at: 2026-12-26
---

## Intent
1. `softure-deploy init` without `--workflows-ref` writes every caller workflow (`deploy.yml`, `release.yml`,
   `release-notes.yml`, `checks.yml`, Cloudflare `backup.yml`) with `uses:` pinned to the commit of the release tag
   `deploy@<version>` of the CLI that runs, instead of the moving `master`.
2. `master` stays available only behind an explicit `--workflows-ref=master` (still with the warning).
3. A build that carries no release commit (a local or branch build, never a published one) keeps today's behaviour:
   `master` with the warning that prints the pinning command.

## Context
- Quality review 2026-12-26 (security, report PR #2078), suggestion QR-42f79355 (runtime-hardening): the deploy step
  of the generated caller gets the production SSH key and every secret, and runs SOFTURE/AI's action at `master`.
- The release README note on `--start-period` (PR #2085, ops warm-up) rides this release too.

## Constraints
- Patch release (0.7.30): no API change for dependents.
- No network call at init time: the commit is stamped into the package when the release builds it.
- The stamp must be the commit the release tag names, which is the commit the release workflow builds.

## Notes
- `frame` skipped: the report states the problem and the proposed fix.
