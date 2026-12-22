---
change_id: ui-mini-progress-copy-props
title: "ui: document that MiniProgress takes its copy by props, not from the provider"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-ocpr92
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
An app that sets `miniProgress` copy on `UiLocaleProvider` / `SoftureThemeProvider` knows that `MiniProgress` does not
read it: the README and CHANGELOG say it takes `locale` and `messages` by props, like `ServerExternalLink`, and a
test pins that behaviour. The README also says what `Tabs` does with `aria-controls`.

## Context
- `MiniProgress` (`foundation/ui/src/ui/progress-bar.tsx`) is server-safe, with no client part; its default name
  (0.3.13, `ui-mini-progress-name`) comes from `getCopy("miniProgress", { locale, messages })` on its own props.
- The README's Locale and Own translation paragraphs name only `ServerExternalLink` as taking copy by props.
- Round 2 of the #1876 review raised this as a warning.

## Scope
- README: both sentences name `MiniProgress` next to `ServerExternalLink`; the Tabs paragraph mentions
  `aria-controls` on mounted panels only.
- CHANGELOG 0.3.13 entry says the copy comes by props.
- Test: provider copy does not rename a bar; its own `messages` prop does.
- Out of scope: theme-notion's own `MiniProgress` (a separate package and change).

## Decisions (auto)
- Document, not a client part: `progress-bar.tsx` is deliberately server-safe (no hook, no client directive), and a
  client wrapper for one fallback name would add a client boundary to every table cell that draws the bar.
- The entry goes under `## 0.3.13`, not a new 0.3.14: 0.3.13 is merged but not published (npm latest 0.3.12, no
  `ui@0.3.13` tag), so a version that would never be published is not created.

## Notes
- research skipped: the previous change's research (`archive/2026-12-22-ui-mini-progress-name/`) covers the
  component; the provider's behaviour was read in `src/ui/locale.tsx` and `src/ui/copy.ts`.
- frame skipped: the review names the gap and the fix.
