---
change_id: theme-notion-tab-bar-test-text-1650
title: "theme-notion: TabBar test reads the accessible text from a DOM, not a tag-stripping regex (issue #1650)"
status: archived
roadmap_item: null
issue: 1650
branch: claude/project-thread-e5ysmw
created: 2026-12-03
updated: 2026-12-03
archived_at: 2026-12-03
---

## Intent
Clear the code-scanning alert on `themes/theme-notion/tests/notion/TabBar.test.tsx`: the test that checks a tab's
accessible text must not compute it with an ad-hoc regex over markup. Issue #1650 (`security`, `pkg: theme-notion`).

## Context
The alert points at a test, not at shipped code: the package's `files` ship `dist`, `src` and the CHANGELOG, never
`tests/`. The test removes the hidden mark and every tag with regular expressions to get the tab's text.

## Scope
- Replace the regex stripping with a happy-dom document: parse the markup, drop `aria-hidden` subtrees, read
  `textContent`.
- Out of scope: any change to `src/` (no release, no Design System artifact change).

## Decisions (auto)
- Recorded in `plan.md`.

## Notes
- frame skipped: the alert names the file, the line and the rule.
- Archived 2026-12-03: the TabBar status test reads the accessible text from a happy-dom document instead of
  stripping tags with regular expressions; test-only, no release.
