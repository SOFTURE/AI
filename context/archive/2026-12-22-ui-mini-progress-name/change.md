---
change_id: ui-mini-progress-name
title: "ui: MiniProgress always has an accessible name; Tabs points aria-controls only at mounted panels"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-ocpr92
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
A `MiniProgress` from `@softure-ai/ui` always reaches assistive technology with a name. Today its props leave
`aria-label` and `aria-labelledby` optional while both visible copies of its figure are `aria-hidden`, so a bar drawn
without either is an unnamed `progressbar` (axe `aria-progressbar-name`). The type should make that impossible.

## Context
- `foundation/ui/src/ui/progress-bar.tsx`: `MiniProgressProps` spreads `HTMLAttributes<HTMLDivElement>`, so both
  naming attributes are optional. `ProgressBar` next to it already requires `label`.
- Review round 1 of #1876 also suggested a fold-in: `Tabs` sets `aria-controls` on every tab, but only the selected
  panel (and `isAlwaysMounted` ones) is in the DOM, so the other tabs point at ids that do not exist.

## Scope
- `MiniProgress`: without `aria-label` or `aria-labelledby`, a default name from the new `miniProgress.label` copy
  (`locale`/`messages` props), so no bar is unnamed. A stricter type that requires a name is a later, breaking change.
- `Tabs`: `aria-controls` only on tabs whose panel is mounted.
- Tests, README/CHANGELOG entry, patch version.
- Out of scope: theme-notion's own `MiniProgress` (a different component on Radix, a separate package).

## Decisions (auto)
- A default name instead of a type that requires one: requiring `aria-label`/`aria-labelledby` would stop an app that
  omits them from compiling on a patch update, and the #1876 brief releases no API break. The copy default keeps
  every caller compiling and names every bar; the required type is left for a later minor, described on the issue.
- Patch release (0.3.13): a dozen packages pin `^0.3`, and nothing breaks.
- `aria-label` / `aria-labelledby` stay the naming props (not a new `label` prop): `label` already means the figure
  drawn inside the bar.

## Notes
- frame skipped: the review finding names the defect and the fix.
