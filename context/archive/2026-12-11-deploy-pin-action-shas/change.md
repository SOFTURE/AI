---
change_id: deploy-pin-action-shas
title: "deploy and other workflows: pin third-party actions to commit SHAs (issue #1727)"
status: archived
roadmap_item: null
issue: 1727
branch: claude/project-thread-dil0fg
created: 2026-12-11
updated: 2026-12-11
archived_at: 2026-12-11
---

## Intent

An adopting app pins every SOFTURE reusable workflow and composite action to a full commit SHA, but those workflows
and actions call third-party actions by moving major tags (`actions/checkout@v7`). Whoever controls such a tag can
change what runs inside the app's jobs, including the `deploy` action, which receives the production SSH key and every
compose secret. Every third-party `uses:` in the repository's workflows, composite actions, shipped templates and
examples is pinned to a full commit SHA with its version in a trailing comment, and a guard keeps it that way.

## Context

- Issue #1727 (labels: `enhancement`, `pkg: deploy`, `pkg: backup`), filed after a quality review of an adopting app.
- Third-party actions in use: `actions/checkout`, `actions/setup-node`, `actions/cache`, `actions/upload-artifact`,
  `actions/download-artifact`, `docker/build-push-action`, `docker/login-action`, `docker/setup-buildx-action`.
- Dependabot's `github-actions` ecosystem already updates the actions weekly; it understands SHA pins with a version
  comment and bumps both.

## Constraints

- Behaviour unchanged: each pin is the commit the current major tag points to today.
- First-party `SOFTURE/AI/...` references are not third-party: the reusable workflows call none at a moving ref, and
  the examples document pinning them to the release commit.

## Notes

- Frame skipped: the issue states the problem and the fix; no product question.

## Done

- 113 third-party `uses:` lines in 23 files pinned to the commit of their current major tag, with `# vX.Y.Z`.
- `findUnpinnedActions` in `@softure-ai/deploy/testing`; `tests/repo/pinned-actions.test.ts` guards the repository.
- deploy README section "Pinned actions in the app's workflows"; deploy and backup CHANGELOG `Unreleased` entries
  (released with the next deploy and backup versions).
