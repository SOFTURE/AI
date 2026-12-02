---
change_id: config-language-grafana-rules-1595
title: "config: the language gate skips the owner-facing alert texts of ops/grafana/rules.json (issue #1595)"
status: archived
roadmap_item: null
issue: 1595
branch: claude/project-thread-n5d4gq
created: 2026-12-02
updated: 2026-12-02
archived_at: 2026-12-02
---

## Intent

Close [issue #1595](https://github.com/SOFTURE/AI/issues/1595): `@softure-ai/observability` documents one place for an
app's alert rules, `ops/grafana/rules.json` (#1589). An owner who reads the alert mails in their own language keeps the
rule titles and annotations in that language, and `softure-check-language` refuses them, so the file has to move to a
`pl/` folder and every command needs `--rules`. The gate skips the owner-facing texts of that file (they are copy the
owner reads in the alert mail, like a message dictionary), so the rules stay at the documented path.

## Context

Labels: none on the issue (gap between `@softure-ai/config` and `@softure-ai/observability`, found in an adopting app).
The gate lives in `tools/config/src/language/`; #1590 added the same kind of structural skip for owner fields in
`context/state.json` and `context/workflow.json` (`owner-fields.ts`).

## Constraints

- Only the owner-facing strings are skipped: `folder.title`, each rule's `title` and every value under its
  `annotations`. Uids, the receiver, the group, queries, labels and every other value stay checked.
- Only a file whose path is `ops/grafana/rules.json` or ends with `/ops/grafana/rules.json`; an unparsable file is
  checked in full.
- `grafana check` / `grafana apply` keep their single path; no change to an app's repository.

## Notes

- Framing: skipped. The issue names the conflict, the evidence and three proposals; option 2 (the gate) is the one
  that keeps the single path #1589 set out.
- Archived 2026-12-02: the gate skips the alert texts of the rules file, with tests, README and CHANGELOG under
  Unreleased.

## Done
`softure-check-language` skips the alert texts of `ops/grafana/rules.json` (folder `title`, rule `title`,
`annotations`), so an owner-language rules file stays at the path `@softure-ai/observability` documents. Every
other value stays checked. Tests, README, CHANGELOG under `## Unreleased`; ships in the next `@softure-ai/config`
release.
