---
change_id: theme-notion-badge-icon-size-2183
title: "theme-notion: name and guard the icon size precedence inside Badge and Status that 0.70.0 changed (issue #2183)"
status: archived
roadmap_item: null
issue: 2183
branch: claude/project-thread-p4qu99
created: 2027-01-02
updated: 2027-01-02
archived_at: 2027-01-02
---

## Intent
Since theme-notion 0.70.0 (component classes, issue 2176) a size utility on an icon inside a `Badge` or a `Status`
(`<TriangleAlert className="size-3.5" />`) wins over the badge's own icon size; in 0.69.0 it never applied. The 0.70.0
notes say the look is unchanged. The changelog and the README name the new precedence and how to keep the badge's
size, and a test pins it, so the behaviour is a documented contract instead of an accident. Closes #2183.

## Context
- Issue #2183 (theme-notion bug), follow-up of #2176 / PR #2178 (theme-notion 0.70.0, theme-kit 0.1.12).
- The issue offers two ways: document the new behaviour (its recommendation, matches `Button`), or restore the old
  precedence for child rules.

## Constraints
- No change to any component's look outside the icon-with-a-size case.
- Public text stays neutral ("an adopting app").

## Notes
- `frame` skipped: the issue states the cause, the measurement and the two options.

## Done
- The changelog (0.70.0 and 0.70.1), the theme-notion README and the theme-kit README name the precedence: a size
  utility on an icon inside a `Badge` or `Status` wins; remove it to keep the badge's size. A test pins it. theme-notion 0.70.1.
