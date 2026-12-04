---
change_id: config-language-owner-entry-titles-1653
title: "config: the language gate skips owner-entry titles and owner_queue[].text (issue #1653)"
status: archived
roadmap_item: null
issue: 1653
branch: claude/project-thread-ssm2th
created: 2026-12-04
updated: 2026-12-04
archived_at: 2026-12-04
---

## Intent

Close [issue #1653](https://github.com/SOFTURE/AI/issues/1653): since #1590 the language gate skips the owner fields of
an owner entry, but not the entry's own head line (the checkbox under `## Owner decisions and checks` /
`## Before the next release`, the `- **Owner step:**` / `- **Owner check:**` line of a `## Roadmap handoff`), nor
`text` in `context/state.json` `owner_queue[]`. WORKFLOW §12.1.1 makes that line the entry's title, in `chatLanguage`,
and `context_state.py` copies it into `text`. The pre-commit hook then refuses every commit that stages `roadmap.md`
or `state.json` while an open entry has a non-English title, and the title cannot be re-worded because the entry id is
derived from it.

## Context

Labels: `bug`, `pkg: config`. The gate lives in `tools/config/src/language/owner-fields.ts` (#1590, #1595).

## Constraints

- Only item head lines inside the three owner sections are skipped, a ticked one with its `— done/declined/later: …`
  suffix included. The same line under any other heading stays checked.
- In `context/state.json`, `owner_queue[].text` joins the skipped values; every other key and file stays checked.

## Notes

- Research: kept short in research.md; framing skipped, the issue names the cause, the place and the fix.
- Archived 2026-12-04: the gate skips owner-entry titles and `owner_queue[].text`, with tests, README and CHANGELOG
  under Unreleased.

## Done
`softure-check-language` skips an owner entry's title (the checkbox or owner line in the three owner sections, a
ticked one with its tail) and `owner_queue[].text` in `context/state.json`, so a title in `chatLanguage` no longer
blocks a commit. The same lines elsewhere stay checked. Tests, README, CHANGELOG under `## Unreleased`; ships in
`@softure-ai/config` 0.2.1.
