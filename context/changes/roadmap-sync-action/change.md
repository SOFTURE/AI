---
change_id: roadmap-sync-action
title: "Roadmap and context/state.json are settled on master by the roadmap-sync workflow (issue #1793)"
status: implementing
roadmap_item: null
issue: 1793
branch: claude/project-thread-c93gs2
created: 2026-12-15
updated: 2026-12-15
---

## Intent
Parallel pull requests stop conflicting on `context/foundation/roadmap.md` and `context/state.json`: branches never
write them, and a `roadmap-sync` workflow settles both on master after every merge (`worktree.cloudState: "action"`,
WORKFLOW.md §2 of `@softure-ai/skills`). Owner decision from the cockpit issue #1793.

## Context
- `@softure-ai/skills` is already at 0.45.2 (the issue's minimum); every other `@softure-ai/*` package here is a
  workspace, so nothing else to bump.
- This repository works from issues (`autonomy.source: "issues"`), its roadmap is idle (`roadmap: none`). The sync
  therefore mostly regenerates `context/state.json`; item rows apply once a roadmap resumes.
- master carries the ruleset `master` (pull request required, no bypass actors), so a `GITHUB_TOKEN` push to master
  is refused.

## Constraints
- No release, no production deploy: CI and repository configuration only.
- Actions are pinned to commit SHAs (`tests/repo/pinned-actions.test.ts`); every job has a timeout.
- The `context-doctor` check run keeps its name and still runs on every pull request and every push to master.
