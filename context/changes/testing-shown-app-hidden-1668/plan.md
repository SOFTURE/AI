# Plan: testing-shown-app-hidden-1668

## Approach
- `SHOWN_SELECTOR` becomes `:not([hidden][id^="S:"] *):not([hidden] [id^="S:"] *)`: the descendants of a hidden
  segment wrapper (`div`, `table`) and of a segment element inside a hidden table (`tbody`, `tr`, `colgroup`) are left
  out; an app's own `[hidden]` container is not.

## Phases
### Phase 1: scope the selector to React's streamed segments (TDD)
- Test first (red) in `tests/playwright-browser.test.ts`: a page with an app wizard (`<section hidden>` step with an
  input holding a value, `<fieldset disabled hidden>`), plus a React segment copy in the `div` shape and a table
  segment in the `<table hidden><tbody id="S:1">` shape. `shown(…)` finds the app's hidden field (value readable,
  count 1) and leaves out both streamed copies.
- Code, JSDoc, README row and paragraph, CHANGELOG `## Unreleased`.
- Done when: red seen, then `npx vitest run foundation/testing` green; typecheck, lint (language gate) and the testing
  build pass.

## Decisions (auto)
- Scope by React's segment id (`S:` prefix) rather than add an option to `shown`: the issue's first suggestion, and the
  hidden copy is the only thing `shown` exists to leave out. No option means no lint escape is needed in apps.
- `id^="S:"`, not `id*="S:"`: Next sets no identifier prefix, and a substring match could catch an app's own id.
- Patch release (0.8.1): a fix of 0.8.0's behaviour, and apps on `^0.8.0` pick it up without a bump.

## Progress
- [x] Phase 1: scope the selector to React's streamed segments (TDD) (fd48e49; red first: the new test timed out on `locator.inputValue` for the app's hidden wizard field; after: `npx vitest run foundation/testing` 15 files, 199 tests green with `PLAYWRIGHT_CHROMIUM_PATH` set to the full Chrome as CI does; typecheck, ESLint, language gate and the testing build pass)
