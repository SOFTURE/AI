---
change_id: theme-notion-tabbar-link-component
title: "theme-notion: TabBar takes a router's link component (issue #1575)"
status: archived
roadmap_item: null
issue: 1575
branch: claude/project-thread-81g3q7
created: 2026-12-01
updated: 2026-12-01
archived_at: 2026-12-01
---

## Intent
`TabBar` takes an optional `linkComponent` (a router's link, the same shape as `ListEntry`'s), so a tab click in a
Next.js App Router app is a client navigation instead of a full document load. Issue #1575 (`enhancement`,
theme-notion).

## Context
theme-notion 0.43.0 renders every `TabBar` tab as a plain `<a href>`. `ListEntry` already takes `linkComponent`
(`ListEntryLinkComponent`: `href`, `className`, `children`).

## Scope
- `TabBar`: optional `linkComponent` used for every tab; the default stays a plain `a`. The link keeps `href`,
  `className`, `data-tab`, `data-size` and `aria-current`.
- Exported type `TabBarLinkComponent`, unit tests for both paths, README, CHANGELOG `Unreleased`.
- Out of scope: other navigation components; the rendered markup without `linkComponent` (unchanged).

## Decisions (auto)
- Recorded in `plan.md`.

## Notes
- research skipped: the issue names the component, the prop and its shape, and `ListEntry` is the existing pattern.
- frame skipped: the problem is a named gap with a named fix.
- Archived 2026-12-01: `TabBar linkComponent` ships in theme-notion with tests, README and CHANGELOG `Unreleased`.

## Done
`TabBar` takes `linkComponent` (exported type `TabBarLinkComponent`): every tab renders through a router's link with
`href`, `className`, `data-tab`, `data-size` and `aria-current`, so a tab click is a client navigation; without it the
tabs stay plain `a` links. Tests, README, CHANGELOG `Unreleased`. Released in the next theme-notion minor.
