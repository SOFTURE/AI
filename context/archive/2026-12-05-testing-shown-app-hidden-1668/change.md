---
change_id: testing-shown-app-hidden-1668
title: "testing: shown() leaves out only React's streamed segments, not the app's own [hidden] containers (issue #1668)"
status: archived
roadmap_item: null
issue: 1668
branch: claude/project-thread-bcw92e
created: 2026-12-05
updated: 2026-12-05
archived_at: 2026-12-05
---

## Intent
A spec of an adopting app can wrap a locator in `shown(…)` and still reach fields inside the app's own `hidden`
containers (wizard steps rendered together with `hidden={step !== current}`, `<fieldset disabled hidden>` kept in the
DOM so its values survive). Only React's hidden streamed copy of a late Suspense boundary stays left out. Issue #1668
(`bug`, `pkg: testing`).

## Context
`SHOWN_SELECTOR` in `@softure-ai/testing` 0.8.0 is `:not([hidden] *)`, which leaves out every `[hidden]` subtree.
After an adopting app wrapped 528 page-level locators (as `@softure-ai/config` 0.3.0 requires), 8 of 336 integration
tests went red with "element(s) not found", all on fields inside the app's own `hidden` containers; absence assertions
on such fields passed vacuously. The app keeps those bodies unwrapped behind a lint disable block.

## Scope
- `foundation/testing/src/playwright/shown.ts`: `SHOWN_SELECTOR` leaves out only the subtrees React inserts for a
  streamed segment (`<div hidden id="S:…">`, `<table hidden id="S:…">`, `<table hidden><tbody|tr|colgroup id="S:…">`).
- Browser tests (red first): a field inside an app's own `[hidden]` container is found by `shown(…)`; the streamed copy
  is still left out, in the `div` and the `table` shapes.
- README row and paragraph, CHANGELOG, patch release of `@softure-ai/testing`.
- Out of scope: `@softure-ai/config`'s rule (its text names `<div hidden id="S:0">`, still right); React's SVG / MathML
  segment shapes (`aria-hidden` with `display:none`, no `hidden` attribute; 0.8.0 did not cover them either).

## Notes
- frame skipped: the issue names the cause, the measurement and the fix (scope the selector to React's boundary).
- Archived 2026-12-05: `SHOWN_SELECTOR` leaves out only React's hidden streamed segments; a browser test covers an
  app's own hidden wizard step and fieldset, and the `div` and table-body segment shapes; README and CHANGELOG.

## Done
`shown(…)` from `@softure-ai/testing/playwright` leaves out only React's hidden streamed copy of the page, so a spec of
an adopting app reaches fields inside the app's own `hidden` containers (wizard steps, hidden fieldsets) and can drop
its `eslint-disable softure/shown-locators` blocks for them.
