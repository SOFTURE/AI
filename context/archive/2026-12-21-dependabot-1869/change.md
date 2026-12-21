---
change_id: dependabot-1869
title: "deps: land Dependabot #1869 (satori 0.67.0 to 0.67.1) with the pin test that follows it"
status: archived
roadmap_item: null
issue: null
branch: claude/project-thread-1oja8y
created: 2026-12-21
updated: 2026-12-21
archived_at: 2026-12-21
---

## Intent

Land Dependabot #1869 (`satori` 0.67.0 to 0.67.1 in marketing-kit) on master. Its unit shard 4/4 is red, so it
becomes a change of its own (AGENTS.md, Dependabot pull requests). Outcome: marketing-kit depends on satori 0.67.1,
the gates pass, and #1869 is superseded once this merges.

## Context

- The only failing test is `tools/marketing-kit/tests/satori-isolation.test.ts` > "pins satori to one exact version":
  `expected '0.67.1' to be '0.67.0'` (run 50751177896, job 156609071291).
- The exact pin comes from #254 (satori 0.35.2 and 0.36.0 crashed on import): the kit pins one known-good version and
  the test guards that the pin is exact. dependabot-1865 (PR #1867) moved the pin to 0.67.0 by the same rule; 0.67.0
  is not special.
- satori 0.67.1 changes only its playground and docs (release notes, vercel/satori#994).

## Constraints

- Keep the update as Dependabot proposed it. No deploy.

## Notes

- research and frame skipped: the failure and its cause are read directly from the CI log and reproduced locally;
  the pin rule is recorded in the archived marketing-kit-satori-crash change; there is no product question.
- Archived 2026-12-21: marketing-kit pins satori 0.67.1 and the pin test follows it; gates green.

## Done

- satori 0.67.1 in marketing-kit (Dependabot #1869), still pinned to one exact version (#254).
- marketing-kit, whose `dependencies` range moved, goes out in a patch release.
