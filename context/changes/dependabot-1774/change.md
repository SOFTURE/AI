---
change_id: dependabot-1774
title: "deps: land Dependabot #1774 (npm minor/patch group, 18 updates) with a lockfile npm ci accepts"
status: in_progress
roadmap_item: null
issue: null
branch: claude/project-thread-oi7hmd
created: 2026-12-14
updated: 2026-12-14
---

## Intent

Land Dependabot #1774 (npm minor/patch group, 18 updates) on master. Every CI job that installs dependencies fails on
it at `npm ci`, so it becomes a change of its own (AGENTS.md, Dependabot pull requests). Outcome: all 18 updates land
with a lockfile that `npm ci` accepts, the gates pass, and #1774 is superseded once this merges.

## Context

- `npm ci` on #1774 stops with `Missing: @typescript/native@7.1.0-dev.20261202.1 from lock file` (job 151422183362,
  "typecheck + lint + language"); the other 20 red jobs fail at the same install step.
- Same cause as dependabot-1533 and dependabot-1692: Dependabot's lockfile drops the nested `@typescript/native`
  entries that typescript-eslint's optional peer brings in.

## Constraints

- Keep every update Dependabot proposed. No deploy.

## Notes

- research and frame skipped: the failing step and its cause are read directly from the CI log and match
  dependabot-1692; there is no product question.
