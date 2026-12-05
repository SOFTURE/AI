# Implementation review: testing-shown-app-hidden-1668

Verdict: approve.

- Matches the plan: `SHOWN_SELECTOR` is `:not([hidden][id^="S:"] *):not([hidden] [id^="S:"] *)`; `shown` and every
  helper built on it (`selectField`, `listRow`, the field assertions, the auth forms, `expectTouchTargets`) follow it
  without further edits.
- The second clause uses a descendant combinator, so a row segment (`<table hidden><tr id="S:n">`), which the HTML
  parser wraps in an implied `<tbody>`, is covered too.
- Tests: the new browser test was red before the fix (`locator.inputValue` timed out on the app's hidden wizard
  field) and is green after; it also proves the `div` and table-body streamed copies stay left out. The four existing
  streamed-copy tests (static `<div hidden id="S:0">`) stay green, so 0.8.0's guarantee holds.
- Docs: README row and paragraph, JSDoc and CHANGELOG `## Unreleased` with a migration line (drop the lint disable
  blocks for the app's own hidden containers).
- API: same exports, narrower exclusion, a fix of 0.8.0: patch (0.8.1).
- Not covered, as in 0.8.0: React's SVG / MathML segments (`aria-hidden`, `display:none`, no `hidden` attribute).
