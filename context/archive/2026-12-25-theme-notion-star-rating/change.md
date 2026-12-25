---
change_id: theme-notion-star-rating
title: "theme-notion: a star rating to show and pick 1 to 5 stars"
status: archived
roadmap_item: null
branch: claude/theme-notion-star-rating
created: 2026-12-25
updated: 2026-12-25
archived_at: 2026-12-25
---

## Intent
`StarRating` shows 1 to `max` stars read only (one image named by its value) and, with `onValueChange`, lets a person
pick them (a radio group: click, tap, arrow keys, Home, End, a hover preview, an optional clear), with 44 px targets for
a phone. Closes #2038.

## Context
- Found in an adopting app: a place's details card shows and takes ratings of 1 to 5 stars; the theme had no stars, and
  the app's rules forbid drawing them with its own classes.

## Constraints
- Tokens only (palette yellow for given stars, muted text colour for the rest); texts through `messages`.

## Notes
- `research` and `frame` skipped: a new leaf component built from the theme's `Button` and Lucide's star, no existing
  component changes.
