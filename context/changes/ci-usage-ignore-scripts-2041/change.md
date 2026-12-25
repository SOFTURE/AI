---
change_id: ci-usage-ignore-scripts-2041
title: "ci-usage: the report job installs a self-contained CLI without install scripts (issue #2041)"
status: open
roadmap_item: null
issue: 2041
branch: claude/project-thread-gsp4zn
created: 2026-12-25
updated: 2026-12-25
---

## Intent
The `report` job of the reusable `ci-usage.yml` workflow, whose token can write issues, runs exactly the code of the
pinned `@softure-ai/ci-usage` version: no install script of any package runs, and no dependency resolved at run time
is loaded.

## Context
- Issue #2041 (labels `security`, `pkg: ci-usage`): the job installs the CLI with
  `npm install --save-exact "@softure-ai/ci-usage@$CLI_VERSION"`, without a lockfile and with install scripts on,
  while the job's token has `issues: write`. deploy and backup moved to `--ignore-scripts` and self-contained bundles
  in #1971; ci-usage was not part of that change.

## Scope
- In: `--ignore-scripts` on the install; the `softure-ci-usage` bin built as a self-contained bundle
  (`scripts/bundle-cli.mjs`); a repository guard: every `npm install` in a workflow job whose token can write runs
  with `--ignore-scripts`; README and CHANGELOG; the ci-usage release.
- Out: `npm ci` from a lockfile; jobs with a read-only token; composite actions (they declare no permissions).

## Notes
- frame skipped: the issue names the gap and the fix, and #1971 set the pattern.
