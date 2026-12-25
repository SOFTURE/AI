---
change_id: ci-usage-ignore-scripts-2041
title: "ci-usage: the report job installs a self-contained CLI without install scripts (issue #2041)"
status: archived
roadmap_item: null
issue: 2041
branch: claude/project-thread-gsp4zn
created: 2026-12-25
updated: 2026-12-25
archived_at: 2026-12-25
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
- Archived 2026-12-25: the report job installs the CLI with --ignore-scripts, the bin is a self-contained bundle, and
  a repository guard keeps every npm install of a job that can write free of install scripts.

## Done
- `ci-usage.yml` installs the CLI with `--ignore-scripts`; `softure-ci-usage` is a self-contained bundle
  (`scripts/bundle-cli.mjs`); guard `tests/repo/npm-install-scripts.test.ts` over every workflow job that can write
  (release.yml's npm self-update fixed too).
- Released in this pull request's version bump: `@softure-ai/ci-usage@0.1.4`, workflow `cli-version` 0.1.4.
