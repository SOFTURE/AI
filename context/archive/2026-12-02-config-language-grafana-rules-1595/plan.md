---
change_id: config-language-grafana-rules-1595
status: archived
---

# Plan: owner-language alert texts in ops/grafana/rules.json pass the language gate (issue #1595)

Input: change.md, research.md. Complexity: small (one module, its tests, docs).

## Phase 1: skip the alert texts (TDD)

Files: `tools/config/src/language/owner-fields.ts`, `tools/config/tests/pl/owner-fields.test.ts`.

- Red tests first: a rules file with Polish `folder.title`, rule `title` and `annotations.summary` / `description`
  passes at `ops/grafana/rules.json` and at `apps/web/ops/grafana/rules.json`; a Polish label value, receiver or
  group on another line still fails; the same file at another path fails; an unparsable file is checked in full.
- `readOwnerFieldValues` also returns, for the Grafana rules path, `folder.title`, every `rules[].title` and every
  string under `rules[].annotations`; `findPolishText` already blanks them.

## Phase 2: docs

`tools/config/README.md` (language gate section), `tools/config/CHANGELOG.md` `## Unreleased`,
`foundation/observability/README.md` ("Where the rules live": the texts may be in the owner's language).

## Decisions (auto)

- Option 2 of research (the gate), the single path stays.
- Labels stay checked: they are routing keys, not mail prose.
- The dashboard file is out of scope (the issue names only the rules).
- Release `@softure-ai/config` as a patch (0.1.9): dependents' ranges are checked at release time.

## Progress

- [x] Phase 1: skip the alert texts, b4f0a40
- [x] Phase 2: README and CHANGELOG, 63d5803
- [x] Implementation review: approved
