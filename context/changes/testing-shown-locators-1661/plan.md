# Plan: testing-shown-locators-1661

## Approach
- `foundation/testing/src/playwright/shown.ts`: `shown(locator)` and the `SHOWN_SELECTOR` (`:not([hidden] *)`).
- The helpers named in `change.md` wrap their page-level locators in `shown`.
- `tools/config/src/eslint/shown-locators.ts`: rule `shown-locators` as a plain ESLint rule module reading
  `parserServices` (no type information: the rule does nothing). Plugin `softure` (`softurePlugin`) exported from
  `@softure-ai/config/eslint`; `createSoftureEslintConfig` adds `softure/shown-locators` on `fixtures.files` when a
  fixtures module is named, unless `fixtures.shownLocators` is `false`.

## Phases
### Phase 1: `shown` and the package's helpers (TDD)
- Test first (red) in `tests/playwright-browser.test.ts`: a page with a shown copy and a `<div hidden>` copy of a
  select field, a list row and a form field; `selectField`, `listRow`, `expectFieldPresent` fail strict mode / count 2
  before, pass after; `shown(page.locator(…))` resolves 1 element while the raw locator resolves 2, and a CSS-hidden
  element still matches.
- Code, export, README rows, CHANGELOG `## Unreleased`. Done when red seen, then green.
### Phase 2: the lint rule
- Tests first in `tools/config/tests/eslint.test.ts` (temp app with the repository's `node_modules` linked): reported
  for `page.locator`, `page.getByText`, a page named `current`, a `Frame`; not reported for `shown(page.locator(…))`,
  `page.getByRole`, `locator.locator`, a `has` option value, files outside the fixtures block, `shownLocators: false`,
  and without a fixtures module.
- Code, export, README, CHANGELOG `## Unreleased`.
- Done when: the config and testing tests pass; typecheck, lint (language gate) and both builds pass.

## Decisions (auto)
- The rule is on by default in the fixtures block: the guard is the point of the issue; `fixtures.shownLocators: false`
  turns it off for an app that is not ready. Minor bump of config (0.3.0) with a migration line.
- The rule recognises `shown` by its callee name (an identifier `shown`), so an app's local `shown` passes until it
  switches to the package's.
- `Frame` is covered as the issue asks; `FrameLocator` is not a page-level scope (its locators chain from an iframe).
- `getByRole` stays exempt and unwrapped in the helpers: Playwright's role engine already skips `hidden` subtrees.

## Progress
- [ ] Phase 1: `shown` and the package's helpers (TDD)
- [ ] Phase 2: the lint rule
