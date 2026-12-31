---
change_id: deploy-tested-tree-duplicate-runs
title: "deploy-tested-tree: a skipped or cancelled twin of a passed check run no longer hides the pass"
status: archived
archived_at: 2026-12-31
roadmap_item: null
issue: null
branch: claude/deploy-tested-tree-duplicate-runs
created: 2026-12-31
updated: 2026-12-31
---

## Intent

Let `deploy-tested-tree.yml` answer `tested: "true"` when a named check passed on the commit and the commit also
carries another run of the same name, from another workflow run, that was only skipped or cancelled.

## Context

In an adopting app two releases ran the whole unit suite (about an hour each, in one shard) although the last pull
request's head commit had green shards and a green `coverage` on the tag's tree. The head commit carried two check
suites of the same workflow (two `pull_request` events for one push): in the first every job was `skipped` (one
release) or `cancelled` (the other, a concurrency group), in the second every job succeeded. `filter=latest` keeps the
latest run per name within one check suite, so both `coverage` runs came back, and the step requires every matching
run to be a success: `the check run "coverage" of pull request #N is completed (skipped), not a success.`

## Scope

- `.github/workflows/deploy-tested-tree.yml`, function `check_runs`: per check run name, at least one success, and
  every other run of that name `skipped` or `cancelled`. A failure, a timeout, any other conclusion or a run not yet
  completed still answers "false", and so does a name with no success.
- `tests/repo/deploy-workflows.test.ts`, the deploy README and CHANGELOG, deploy 0.7.31 and the CLI defaults of the
  callers.

## Notes

Research skipped: the gap is one function of one workflow, read in full, and the check runs of both failing releases
were read from the API (22 runs each: one suite all skipped or cancelled, one all green). Safety: a skipped or
cancelled run tested nothing and says nothing against the code; the success of the same name ran on the same commit,
which is what the rule already trusts. A name whose only runs are skipped or cancelled stays "not tested".
