---
change_id: theme-flat-atlas-click-handlers
title: "theme-flat-atlas: click handlers on CountryChip and WorldMap countries (issue #1537)"
status: in_progress
roadmap_item: null
issue: 1537
branch: claude/project-thread-ywrtdz
created: 2026-11-30
updated: 2026-11-30
---

## Intent
An app reacts to a click on a country (scroll to it, open its details, count it) through the theme's own props:
`CountryChip` takes an `onClick` and becomes a real button, `WorldMap` takes an `onCountryClick(id, event)` with the
clicked country's id. The app stops putting a delegated listener on a wrapper and reading the package's internal
`data-*` attributes. Issue #1537 (`enhancement`, theme-flat-atlas).

## Context
theme-flat-atlas 0.5.0: `CountryChip` is a `<span>` with no handler; `WorldMap` already takes `onPlaceClick` for its
pins and keys countries by the ISO 3166-1 numeric code world-atlas writes (`countries`, `countryLabels`). Issue #1538
(zoom and pan) changes `WorldMap` in another thread; the two merge one after the other.

## Scope
- `CountryChip`: optional `onClick`; with it the chip renders a `<button type="button">` with a focus ring.
- `WorldMap`: optional `onCountryClick(id, event)` for a click on a country shape with an id; a pointer cursor on
  those shapes while the handler is set.
- README: the new props, and the `data-*` attributes named as styling hooks, not an API. CHANGELOG `## Unreleased`.
- Out of scope: hover callbacks (`onCountryHover`), keyboard focus on map shapes, zoom and pan (#1538).

## Decisions (auto)
- Recorded in `plan.md`.

## Notes
- frame skipped: the issue names the gap and the proposed props.
