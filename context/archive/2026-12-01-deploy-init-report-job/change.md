---
change_id: deploy-init-report-job
title: "deploy: init's deploy.yml carries the report job, and init says when a kept caller lacks it (issue #1569)"
status: archived
roadmap_item: null
issue: 1569
branch: claude/project-thread-ucudn1
created: 2026-12-01
updated: 2026-12-01
archived_at: 2026-12-01
---

## Intent
`softure-deploy init` writes a `.github/workflows/deploy.yml` (VPS host) whose last job calls `deploy-report.yml`, as
`examples/deploy.yml` and the README's "Release report" describe, so every release an app deploys gets its
`## Deployments` table. When `init` keeps an existing caller that has no such job, it prints a warning. Issue #1569
(`bug`, `pkg: deploy`).

## Context
deploy 0.7.10: `templates/.github/workflows/deploy.yml.tmpl` has only `build` and `deploy`; the example and the
Cloudflare template (`templates/cloudflare/.github/workflows/deploy.yml.tmpl`) have the `report` job. An adopting app
set up with `init` showed "version in production unknown" for every release cut with `deploy-cut-release.yml`.

## Scope
- The VPS template gains the example's `report` job, pinned to `--workflows-ref` like the other `uses:` lines.
- `init` warns when it keeps a `.github/workflows/deploy.yml` that does not call `deploy-report.yml` (both hosts).
- Tests (red first), README init table row, CHANGELOG `## Unreleased`, then a patch release.
- Out of scope: rewriting a kept caller (the app owns it; `--force` overwrites as before).

## Decisions (auto)
- Recorded in `plan.md`.

## Notes
- frame skipped: the issue names the missing job, the file and the expected shape.
- Archived 2026-12-01: the VPS `deploy.yml` template carries the `report` job; `init` warns on a kept caller without it.

## Done
`softure-deploy init` writes a `deploy.yml` whose last job calls `deploy-report.yml` at `--workflows-ref` (the
example's `report` job), so releases get the `## Deployments` table; a kept caller without it gets a warning. Tests,
README, CHANGELOG `Unreleased`; ships in the next deploy patch release.
