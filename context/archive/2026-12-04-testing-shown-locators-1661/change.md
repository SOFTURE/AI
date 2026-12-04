---
change_id: testing-shown-locators-1661
title: "testing: page-level locators scoped to the shown page, with a lint guard (issue #1661)"
status: archived
roadmap_item: null
issue: 1661
branch: claude/project-thread-u4q8iu
created: 2026-12-04
updated: 2026-12-04
archived_at: 2026-12-04
---

## Intent
A spec of an adopting app can keep its page-level locators off React's hidden streamed copy of the page: while Next
streams a page, a late Suspense boundary sits in `<div hidden id="S:0">` until React swaps it in, and for that moment a
page-level `locator` / `getByText` / `getByLabel` matches both copies. Issue #1661 (`pkg: testing`).

## Context
An adopting app's master CI went red on an e2e that had passed before: a page-level locator read during the swap
resolved to 2 elements (strict mode). The package's own helpers that take `page` as their scope have the same exposure,
and an app cannot scope them from outside. The app carries a local `shown` and a local lint rule until the packages
ship both.

## Scope
- `@softure-ai/testing/playwright`: export `shown(locator)`, i.e. `locator.and(locator.page().locator(":not([hidden] *)"))`;
  `[hidden]` subtrees are left out, CSS-hidden elements still match.
- The package's own helpers that build a locator on a page-level scope use `shown` (`selectField`, `listRow`,
  `expectFieldAbsent`, `expectFieldPresent`, the auth form helpers, `expectTouchTargets`' default controls).
- `@softure-ai/config/eslint`: a typed rule `softure/shown-locators` (a `locator` / `getByText` / `getByLabel` /
  `getByPlaceholder` / `getByTestId` / `getByAltText` / `getByTitle` call on a Playwright `Page` or `Frame` must be the
  direct argument of `shown(…)`; `getByRole`, locators chained from a locator and `has` / `hasNot` option values are
  exempt), on in the fixtures (e2e) block, with an option to turn it off; the plugin exported for other configs.
- Tests (red first), README, CHANGELOG of both packages, then minor releases of both.
- Out of scope: the example app's own e2e specs (they do not use the preset's fixtures block).

## Decisions (auto)
- Recorded in `plan.md`.

## Notes
- frame skipped: the issue names the problem with a measurement, the three asks and the API shape; the adopting app
  already runs the same helper and rule.
- Archived 2026-12-04: `@softure-ai/testing/playwright` exports `shown` and scopes its page-level helpers with it;
  `@softure-ai/config/eslint` adds the typed rule `softure/shown-locators` in the fixtures block, with browser and
  rule tests, READMEs and CHANGELOGs.

## Done
A spec of an adopting app wraps its page-level locators in `shown(…)` from `@softure-ai/testing/playwright`, so they
never match React's hidden streamed copy of the page; the package's own page-level helpers do the same, and
`@softure-ai/config`'s preset reports an unwrapped one in the fixtures' test files. The adopting app can drop its
local `shown` and its copy of the lint rule once it takes both releases.
