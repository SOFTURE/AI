---
change_id: dependabot-1865
title: "deps: land Dependabot #1865 (npm minor/patch group, 33 updates) with a clean lockfile and the test updates it needs"
status: archived
roadmap_item: null
issue: null
branch: claude/project-thread-qc1klu
created: 2026-12-21
updated: 2026-12-21
archived_at: 2026-12-21
---

## Intent

Land Dependabot #1865 (npm minor/patch group, 33 updates) on master. Five CI jobs are red on it, so it becomes a
change of its own (AGENTS.md, Dependabot pull requests). Outcome: all 33 updates land, the gates pass, and #1865 is
superseded once this merges.

## Context

- "typecheck + lint + language": typescript-eslint 8.76 reports an unnecessary type assertion in
  `modules/blog/tests/module.test.ts:102`.
- Unit shard 1/4: `foundation/testing` isolatedServer and `tools/config` shown-locators tests fail; Dependabot's
  lockfile keeps `@playwright/test` 1.66.1 only under four workspaces' `node_modules`, with no root copy.
- Unit shard 4/4 and theme-notion coverage: the DropdownMenu class-parity case now renders its `defaultOpen`
  submenu (radix-ui 1.9), and marketing-kit's satori pin test still expects 0.64.3.
- theme-notion visual: the Popover case places its content under the anchor instead of over it (radix-ui 1.9 popper).

## Constraints

- Keep every update Dependabot proposed. No deploy.

## Notes

- research and frame skipped: each failure and its cause are read directly from the CI logs and reproduced locally;
  the lockfile cause matches dependabot-1692 and dependabot-1774; there is no product question.
- Archived 2026-12-21: the 33 updates of #1865 land with a rebuilt lockfile and the test updates the new versions
  need; gates green.

## Done

- All 33 updates of Dependabot #1865, with `package-lock.json` rebuilt so one current copy of each bumped package sits
  at the root.
- Tests follow typescript-eslint 8.76, radix-ui 1.9 (DropdownMenu parity fixture, Popover baselines) and satori 0.67.0.
- observability, testing, blog, theme-flat-atlas, theme-notion and marketing-kit, whose `dependencies` or
  `peerDependencies` ranges moved, go out in a patch release.
