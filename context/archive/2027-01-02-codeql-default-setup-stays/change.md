---
change_id: codeql-default-setup-stays
title: "CodeQL stays on default setup: the unused advanced-setup workflow is removed"
status: archived
roadmap_item: null
issue: 2210
branch: claude/project-thread-8l9nhx
created: 2027-01-02
updated: 2027-01-02
archived_at: 2027-01-02
---

## Intent
The owner answered "no" to switching CodeQL from default setup to `codeql.yml` (cockpit #2210, entry
`oq-c5dec09018`; the carried step #2209). Default setup stays, CU-3 of the closed `ci-usage` roadmap is dropped, and the
switched-off `codeql.yml` with its language rules and tests leaves the repository.

## Context
- CU-3 merged `codeql.yml` behind the repository variable `CODEQL_ADVANCED_SETUP` (PR #2200, 27f68d9); it never ran.
- PR #2211 archives the `ci-usage` roadmap and carries the owner step to #2209; the entry is settled at its source
  (`— declined: #2210`) once that archive is on master.

## Constraints
- Default setup is not touched; security scanning continues unchanged.
- `scripts/ci/changed-files.mjs` stays: `scripts/ci/affected.mjs` (ci.yml, e2e.yml) uses it.
- No release, no deploy.

## Notes
- Research skipped: a removal of files this project added hours ago; PR #2200 and its archive
  (`context/archive/2027-01-02-codeql-advanced-setup/`) record what they do and what uses them.

## Decisions (auto)
- D1 Remove rather than keep switched off (the owner allowed both): nothing runs it, and a dormant workflow with its
  own rules and tests is upkeep without a use.

## Done
- `codeql.yml`, `scripts/ci/codeql-languages.mjs` and their test removed; CodeQL keeps running in default setup.
- Entry `oq-c5dec09018` settled at its origin (`— declined: #2210`); CU-3 `dropped` in the archived `ci-usage` roadmap.
