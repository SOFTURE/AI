---
change_id: dependabot-1692
title: "deps: land Dependabot #1692 (npm minor/patch group, 28 updates) with a lockfile npm ci accepts"
status: in_progress
roadmap_item: null
issue: null
branch: claude/project-thread-p8qawd
created: 2026-12-07
updated: 2026-12-07
---

## Intent

Land Dependabot #1692 (npm minor/patch group, 28 updates) on master. Every CI job that installs dependencies fails on
it at `npm ci`, so it becomes a change of its own (AGENTS.md, Dependabot pull requests). Outcome: all 28 updates land
with a lockfile that `npm ci` accepts, the gates pass, and #1692 is superseded once this merges.

## Context

- `npm ci` on #1692 stops with `Missing: @typescript/native@7.1.0-dev.20261202.1 from lock file` (job 146425284016,
  "typecheck + lint + language"); the other 20 red jobs fail at the same install step.
- typescript-eslint declares the optional peer `@typescript/native` (`npm:typescript@>=7.1.0-dev…`). Dependabot's
  lockfile drops its nested entries under typescript-eslint, its parser, type-utils and utils, so `npm ci` finds the
  lock incomplete. Same cause as dependabot-1533.

## Constraints

- Keep every update Dependabot proposed; change nothing else in the manifests. No deploy.

## Notes

- research and frame skipped: the failing step and its cause are read directly from the CI log and match
  dependabot-1533; there is no product question.
