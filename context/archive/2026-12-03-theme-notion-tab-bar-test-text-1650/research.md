# Research: theme-notion-tab-bar-test-text-1650

## Current state
- `tests/notion/TabBar.test.tsx` ("puts the status label into the tab's accessible text and hides only the mark")
  renders the strip with `renderToStaticMarkup`, removes the first `aria-hidden` span with one regex and every tag with
  a second, and compares the rest with `"ASYSTENT, all current"`.
- The file runs in the node environment; other theme-notion tests use happy-dom (`// @vitest-environment happy-dom`),
  and `happy-dom` is a root devDependency.
- The package publishes `dist`, `src` and `CHANGELOG.md` only: the flagged line never reaches npm.

## Findings
- The rule (incomplete multi-character sanitization) fires on tag stripping by regex: a single pass can leave
  markup-like text behind. In a test over fixed input there is no exposure, but the pattern is also a weak model of
  the accessible text (it only removes the first hidden span).
- A real DOM gives the same answer without a regex: parse, remove every `[aria-hidden="true"]` subtree, read
  `textContent`.

## Options
1. A happy-dom `Window` inside the one test, so the rest of the file keeps the node environment.
2. Switch the whole file to happy-dom and render with Testing Library.
3. Dismiss the alert as a false positive (owner only).

Recommendation: option 1, the smallest change that removes the pattern and models the accessible text better.
