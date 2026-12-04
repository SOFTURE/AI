# Research: testing-shown-locators-1661

## Findings
- Page-level locators in `foundation/testing/src/playwright`: `selectField(scope)` and `listRow(page)` (`select.ts`),
  `expectFieldAbsent` / `expectFieldPresent` (`assertions.ts`), `registerAccount` / `submitLogin` (`auth.ts`:
  `getByLabel` on the page and `form button[aria-busy]`), `expectTouchTargets` (`touch-targets.ts`, default
  `scope.locator(TAPPABLE_SELECTOR)`; it already skips elements failing `checkVisibility`, so a hidden copy does not
  break it, but scoping keeps it consistent). `getByRole` calls stay as they are: Playwright's role engine skips
  `hidden` subtrees (the issue's table: 1 match).
- `shown` works for a locator built on a `Locator` scope too: `locator.page()` exists on every locator and the `and`
  intersection is a no-op for elements outside `[hidden]`. `:not([hidden] *)` leaves out descendants of a `hidden`
  element; the `hidden` element itself is not React's target (it is the wrapper div), so this matches the issue.
- `tools/config/src/eslint/index.ts` builds the app's flat config; the fixtures block (`softure/fixtures-import`,
  `files` default `e2e/**`, `integration/**`) is the e2e block. It registers no plugin of its own yet. The type-checked
  rules run on TypeScript files only; a JavaScript file has no `parserServices.program`.
- A rule can read types without `@typescript-eslint/utils` (not a peer of the package): `context.sourceCode.parserServices`
  carries `program` and `esTreeNodeToTSNodeMap` when typescript-eslint's parser runs with type information. The
  receiver's type symbol (`Page`, `Frame`) and its declaration file (`playwright-core/types/types.d.ts`) identify a
  Playwright page or frame, whatever the variable is named (`current`, `target`).
- `tools/config/tests/eslint.test.ts` lints files in a temp app; resolving `@playwright/test` types there needs the
  repository's `node_modules` (a symlink into the temp app).
- No workspace package depends on `@softure-ai/config` or `@softure-ai/testing` through a version range (the example
  app takes testing by `file:`), so both can take a minor: testing 0.8.0, config 0.3.0.
