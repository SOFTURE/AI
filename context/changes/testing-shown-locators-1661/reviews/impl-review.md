# Implementation review: testing-shown-locators-1661

Verdict: approve after one fix (applied in the commit of this review).

- Matches the plan: `shown(locator)` is the issue's one-liner (`locator.and(locator.page().locator(":not([hidden] *)"))`),
  exported with `SHOWN_SELECTOR`; `selectField`, `listRow`, the field assertions, `registerAccount` / `submitLogin`
  and `expectTouchTargets`' default controls wrap their page-level locators. `getByRole` calls stay unwrapped.
- The rule `softure/shown-locators` knows a receiver by its type (Playwright's `Page` / `Frame` declaration, a union
  with one included), so `current` / `target` and a helper's `Page | Locator` scope are covered; without type
  information it reports nothing. It reads the parser services directly: no new peer dependency.
- Finding (fixed): an app's local `shown` (`locator.and(locator.page().locator(…))`) was itself reported, since
  `locator.page()` is a `Page`. `.and(…)` arguments only narrow the receiver, like `has` / `hasNot`, so they are now
  exempt; a test covers the local `shown`.
- Tests: the streamed-copy browser tests use a static `<div hidden id="S:0">` copy, which is what React leaves in the
  DOM during the swap; each was red before (strict mode or count 2). The rule tests run the preset on a temp app with
  the real `@playwright/test` types.
- API: additive in testing (minor, 0.8.0). In config the rule is on by default in the fixtures block, a lint break
  for apps with unwrapped page-level locators: minor (0.3.0), a migration line and the `shownLocators: false` opt-out.
- Environment note: the `trackServerActions` alert test fails here with the bundled headless shell (master too) and
  passes with the full Chrome, which is what CI runs (`PLAYWRIGHT_CHROMIUM_PATH`); untouched by this change.
