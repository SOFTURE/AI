# Research: testing-shown-app-hidden-1668

## Findings
- React Fizz writes a completed segment of a late Suspense boundary through `writeStartSegment`
  (`react-dom/cjs/react-dom-server.node.development.js`, the same in Next's compiled `react-dom` and
  `react-dom-experimental`): `<div hidden id="S:n">` in HTML, `<table hidden id="S:n">` in a table,
  `<table hidden><tbody id="S:n">`, `<table hidden><tr id="S:n">` and `<table hidden><colgroup id="S:n">` in table
  bodies, rows and column groups; SVG and MathML use `aria-hidden` and `display:none` with no `hidden` attribute.
  `n` is hex; the prefix is `renderState.segmentPrefix = idPrefix + "S:"`. Next passes no `identifierPrefix` to the
  renderer, so the id starts with `S:`.
- A `<tr>` written straight into `<table hidden>` gets an implied `<tbody>` from the HTML parser, so the segment
  element is a descendant, not always a child, of the hidden table.
- `$RS` moves the segment's children next to its placeholder and removes the wrapper: the hidden copy is gone once
  React swaps it in.
- Every caller of `SHOWN_SELECTOR` goes through `shown` (`select.ts`, `assertions.ts`, `auth.ts`, `touch-targets.ts`),
  so the helpers follow the new selector.
- Tests: `foundation/testing/tests/playwright-browser.test.ts` serves `CSS_HIDDEN_PAGE` and streamed pages with a
  static `<div hidden id="S:0">` copy.
- No workspace package takes `@softure-ai/testing` through a version range (the example app uses `file:`).
