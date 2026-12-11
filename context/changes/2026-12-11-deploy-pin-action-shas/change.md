---
change_id: deploy-pin-action-shas
title: "deploy and other workflows: pin third-party actions to commit SHAs (issue #1727)"
status: open
roadmap_item: null
issue: 1727
branch: claude/project-thread-dil0fg
created: 2026-12-11
updated: 2026-12-11
---

## Intent

An adopting app pins every SOFTURE reusable workflow and composite action to a full commit SHA, but those workflows
and actions call third-party actions by moving major tags (`actions/checkout@v7`). Whoever controls such a tag can
change what runs inside the app's jobs, including the `deploy` action, which receives the production SSH key and every
compose secret. Every third-party `uses:` in the repository's workflows, composite actions, shipped templates and
examples is pinned to a full commit SHA with its version in a trailing comment, and a guard keeps it that way.

## Context

- Issue #1727 (labels: `security`-adjacent hardening, `pkg: deploy`), filed after a quality review of an adopting app.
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

