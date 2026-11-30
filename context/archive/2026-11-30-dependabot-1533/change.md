---
change_id: dependabot-1533
title: "deps: land Dependabot #1533 (npm minor/patch group, 13 updates) with a lockfile npm ci accepts"
status: archived
roadmap_item: null
issue: null
branch: claude/project-thread-mk2brd
created: 2026-11-30
updated: 2026-11-30
archived_at: 2026-11-30
---

## Intent

Land Dependabot #1533 (npm minor/patch group, 13 updates) on master. Every CI job that installs dependencies fails on
it at `npm ci`, so it becomes a change of its own (AGENTS.md, Dependabot pull requests). Outcome: all 13 updates land
with a lockfile that `npm ci` accepts, the gates pass, and #1533 is closed as superseded when this merges.

## Context

- `npm ci` on #1533 stops with `Missing: @typescript/typescript-<platform>@7.1.0-dev.20261129.1 from lock file`
  (job 141656694788, "typecheck + lint + language"); the other 20 red jobs fail at the same step.
- typescript-eslint 8.74 declares the optional peer `@typescript/native` (`npm:typescript@>=7.1.0-dev…`). Dependabot
  dropped its nested lock entries, so npm resolves the peer again at install time and finds the lock incomplete.

## Constraints

- Keep every update Dependabot proposed; change nothing else. No release, no tag, no deploy.

## Notes

- research and frame skipped: the failing step and its cause are read directly from the CI log; there is no product
  question.
- Archived 2026-11-30: the 13 updates of #1533 land with a lockfile `npm ci` accepts; gates green.

## Done

- All 13 updates of Dependabot #1533, with `package-lock.json` regenerated so `npm ci` accepts it (nested
  `@typescript/native` entries for typescript-eslint 8.74).
- Changed published runtime dependencies (`lucide-react` floor in theme-notion and theme-flat-atlas, `hyperframes`
  pin in marketing-kit) ride the next combined release.
