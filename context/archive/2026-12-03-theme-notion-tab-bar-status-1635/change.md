---
change_id: theme-notion-tab-bar-status-1635
title: "theme-notion: TabBar status marks, no current tab and a sub level (issue #1635)"
status: archived
roadmap_item: null
issue: 1635
branch: claude/project-thread-kdhkdz
created: 2026-12-03
updated: 2026-12-03
archived_at: 2026-12-03
---

## Intent
`TabBar` tabs say at a glance whether what they stand for is fine or needs attention (a status mark with accessible
text), a strip can show that no tab is chosen yet (`current={null}`), and a strip nested under another reads as
subordinate (`level="sub"`). Issue #1635 (`enhancement`, `pkg: theme-notion`).

## Context
theme-notion 0.50.0: a tab has a label, an icon before it and a count after it. An adopting app colours the `icon`
slot by hand to show a project's state, which has no accessible text; `current` is required; nested strips have no
documented look.

## Scope
- `TabBarItem.status?: { tone: "success" | "warning" | "danger" | "neutral"; label: string }`: a 14 px mark after the
  label and the count in the tone's colour, `aria-hidden`, and the label as visually hidden text in the tab's name.
- `current: Key | null`: with `null` no tab carries `aria-current`; the overflow fade still works, nothing scrolls.
- `level?: "top" | "sub"`: the sub strip has no full-width bottom border, smaller tabs, and the current tab as a filled
  pill instead of the underline; touch size unchanged.
- Unit tests, gallery cases, the class fixture and visual baselines, README with a nested example, CHANGELOG
  `Unreleased`, the "NOTION · Design System" artifact.
- Out of scope: any change to a strip without the new props (markup byte for byte the same).

## Decisions (auto)
- Recorded in `plan.md`.

## Notes
- frame skipped: the issue names the gaps and the props it wants.
- Archived 2026-12-03: `TabBar` takes `status`, `current={null}` and `level="sub"`, with tests, gallery cases, README,
  CHANGELOG and the Design System artifact (v137-138).

## Done
`TabBar` status marks, no current tab and nested strips: a tab's `status` (`{ tone, label }`) draws a 14 px mark after
its label and count in the tone's colour (check, alert triangle, x, hollow dot), hidden from assistive technology, with
the label as visually hidden text in the tab's name; `current={null}` marks no tab and scrolls nothing; `level="sub"`
draws a nested strip without its own border, with 24 px tabs and the current tab as a filled pill. Without the new props
the markup is unchanged. Tests, gallery cases, fixture, baselines, README, CHANGELOG `Unreleased`, the Design System
artifact (v137-138). An app drops its hand-coloured state icons.
