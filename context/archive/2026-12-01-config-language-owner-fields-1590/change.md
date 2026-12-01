---
change_id: config-language-owner-fields-1590
title: "config: the language gate skips the owner fields the SOFTURE block writes in chatLanguage (issue #1590)"
status: archived
roadmap_item: null
issue: 1590
branch: claude/project-thread-z8qins
created: 2026-12-01
updated: 2026-12-01
archived_at: 2026-12-01
---

## Intent

Close [issue #1590](https://github.com/SOFTURE/AI/issues/1590): the managed SOFTURE block (WORKFLOW §12.1.1) requires
the owner fields of an owner entry (`title`, `why`, `what`, `steps`, `done` / `yes` / `no` / `later`, `refs`,
`origin`) in `chatLanguage`, while `softure-check-language --all` fails on every non-English line, so an adopting app
whose `chatLanguage` is not English cannot keep both rules green. The gate skips exactly those fields: the owner-field
sub-items of owner entries in Markdown and their copies in `context/state.json` and `context/workflow.json`.

## Context

Labels: `bug` (gap of `@softure-ai/config`, found in an adopting app). The gate lives in
`tools/config/src/language/` and is run by this repository's lint and by apps through the `softure-check-language`
bin. The two rules must agree; the block's rule stays (owner fields in `chatLanguage`), the gate follows it.

## Constraints

- Only owner-field sub-items are skipped; the checkbox line, other sections and every other file stay checked.
- In JSON only the owner-field string values of `owner_queue[]` (state.json) and of
  `routines.packageUpdates.hold[]` / `ownerSteps[]` (workflow.json) are skipped; keys and other values stay checked.
- An unparsable JSON file is checked in full.
- No change to an app's repository; README and CHANGELOG say what changed.

## Notes

- Framing: skipped. The issue names the conflict, the evidence and two proposals; the block's rule is kept.
- Archived 2026-12-01: the gate skips owner fields, with tests, README and CHANGELOG under Unreleased.

## Done
`softure-check-language` skips owner fields written in `chatLanguage`: the owner-field sub-items of entries under
`## Owner decisions and checks`, `## Before the next release` and `## Roadmap handoff`, and their values in
`context/state.json` (`owner_queue[]`) and `context/workflow.json` (`routines.packageUpdates`). The checkbox
line and everything else stay checked. Tests, README, CHANGELOG under `## Unreleased`; ships in the next
`@softure-ai/config` release.
