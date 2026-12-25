---
change_id: ui-component-classes
title: "ui: buttons render one component class instead of their whole utility list (issue #2044)"
status: archived
roadmap_item: null
issue: 2044
branch: claude/project-thread-ps3egy
created: 2026-12-25
updated: 2026-12-25
archived_at: 2026-12-25
---

## Intent
`Button`, `ButtonLink`, `ButtonAnchor`, `IconButton` (and so the trigger of `ConfirmActionButton`) render a few short
component classes (`sft-button sft-button-md sft-button-primary`) whose rules ship in `styles.css`, instead of the whole
list of `sft:` utilities per instance. The default look renders a class attribute under 100 characters and looks the
same as before. Closes #2044.

## Context
- Issue #2044 (`enhancement`, `pkg: ui`): an adopting app's list page with 414 icon buttons spends 56 % of its markup
  (about 360 KB uncompressed) on one repeated 880-character class string.
- The app cannot fix it: the package CSS is precompiled with the `sft:` prefix, so the app cannot `@apply` it.

## Constraints
- The look does not change, in every variant, size and state (hover, focus, pressed, disabled).
- `classNames`, `className` and `unstyled` keep working; an app class still wins (layers), and a package's own `sft:`
  utility passed as a slot class still overrides the component default (modal close `sft:-mr-1.5`).
- The utilities stay the source of the look; `styles.css` stays within the 20 kB gzip budget (NFR-7).
- Patch release (other packages peer on `^0.3.0`).

## Notes
- `frame` skipped: the issue states the problem, the measurement and the acceptance.
