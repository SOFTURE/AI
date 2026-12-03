---
change_id: theme-notion-external-link-1634
title: "theme-notion: ListEntry external-link look, a GitHub mark and an external text link (issue #1634)"
status: archived
roadmap_item: null
issue: 1634
branch: claude/project-thread-612nvx
created: 2026-12-03
updated: 2026-12-03
archived_at: 2026-12-03
---

## Intent
A `ListEntry` row that leaves the app (a pull request, a workflow run, a release on the forge) looks different from
in-app navigation: it draws an external-link icon (or the app's own, such as the GitHub mark) instead of the chevron,
opens in a new tab with `rel="noreferrer"` by itself, and tells assistive tech where it goes. The theme ships a
`GitHubIcon` and an `ExternalTextLink` so a text link and a row link to the forge look the same. Issue #1634
(`enhancement`, `pkg: theme-notion`).

## Context
theme-notion 0.50.0: `ListEntry` with `href` always draws a trailing `ChevronRight`; lucide-react 1.x ships no brand
icons, so an app cannot draw the GitHub mark without vendoring an SVG; an app wraps `linkComponent` only to set
`target` and `rel`.

## Scope
- `ListEntry` `external?: boolean | { icon?, label?, hint? }`: the icon in the chevron's place (`size-4`, muted), the
  link with `target="_blank"` and `rel="noreferrer"`, a visually hidden hint from the message layer naming the
  destination ("opens in GitHub, new tab").
- `GitHubIcon`: the GitHub mark, monochrome `currentColor`, sized like a lucide icon (24 px, `className` sizes it).
- `ExternalTextLink`: an inline text link with the same trailing icon, new tab and hint.
- `notionMessages.en.externalLink` copy; tests, gallery case, class fixture, visual baselines, README, CHANGELOG
  `Unreleased`, the "NOTION · Design System" artifact.
- Out of scope: other brand marks.

## Decisions (auto)
- Recorded in `plan.md`.

## Notes
- frame skipped: the issue names the gap and the API it wants.
- Archived 2026-12-03: `ListEntry` `external`, `GitHubIcon` and `ExternalTextLink`, with tests, gallery case, README,
  CHANGELOG and the Design System artifact (v139-140).

## Done
`ListEntry` `external` (`true` or `{ icon, label, hint }`): a row whose `href` leaves the app opens in a new tab with
`rel="noreferrer"` (also through `linkComponent`), draws the external-link icon (or `icon`) in the chevron's place at
`size-4` in the muted colour, and announces "(opens in <label>, new tab)" after the title
(`notionMessages.en.externalLink`, or `hint`). `GitHubIcon` (the GitHub mark in `currentColor`), `ExternalTextLink`
(the same look inside text), `describeExternalLink`, `drawExternalLinkIcon`, `EXTERNAL_LINK_REL`. Tests, gallery case,
fixture, visual baselines, README, CHANGELOG `Unreleased`, the Design System artifact (v139-140).
