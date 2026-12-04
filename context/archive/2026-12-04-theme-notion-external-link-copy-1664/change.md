---
change_id: theme-notion-external-link-copy-1664
title: "theme-notion: ExternalTextLink copy from a provider and the line's colour (issue #1664)"
status: archived
roadmap_item: null
issue: 1664
branch: claude/project-thread-86lfyu
created: 2026-12-04
updated: 2026-12-04
archived_at: 2026-12-04
---

## Intent
An app in another locale sets the external-link hint copy once, not on every link, and an `ExternalTextLink` inside
toned text keeps the line's colour without `text-inherit` on every link. Issue #1664 (`enhancement`,
`pkg: theme-notion`).

## Context
theme-notion 0.53.0: `describeExternalLink` reads `notionMessages.en.externalLink` directly; `ExternalTextLink` and
`ListEntry external` take only a per-link `hint`. `ExternalTextLink` always sets `text-foreground`.

## Scope
- `ExternalLinkProvider` (client) with `messages: Partial<{ newTab, newTabAt }>`: every `ExternalTextLink` and
  `ListEntry external` under it announces that copy; a per-link `hint` still wins.
- `describeExternalLink(target, messages?)` takes the copy as an optional second argument.
- `ExternalTextLink` inherits the text colour (`text-inherit`); the underline stays `decoration-border`.
- Tests, README, CHANGELOG `Unreleased`, gallery baseline when it moves, the "NOTION · Design System" artifact.
- Out of scope: a theme-wide locale provider for every component; picking the icon by destination (app logic).

## Decisions (auto)
- Recorded in `plan.md`.

## Notes
- frame skipped: the issue names both gaps and the proposal.
- Archived 2026-12-04: `ExternalLinkProvider` and `ExternalLinkHint`, `describeExternalLink(target, messages?)`, and
  `ExternalTextLink` inheriting the line's colour, with tests, README, CHANGELOG, gallery and the Design System artifact.

## Done
`ExternalLinkProvider` (#1664): an app sets the external-link hint copy once (`messages={{ newTab, newTabAt }}`) for
every `ExternalTextLink` and `ListEntry` with `external` below it; a text left out stays English and a link's own
`hint` wins. The links stay Server Components (only the client `ExternalLinkHint` reads the copy).
`ExternalTextLink` inherits the line's colour (`text-inherit`), so a red CI value stays red. Tests, README, CHANGELOG
`Unreleased`, gallery baseline, the Design System artifact. An app drops its own context, the `hint` on every link
and `text-inherit` on every link.
