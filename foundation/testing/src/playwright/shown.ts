import type { Locator } from "@playwright/test";

/**
 * Matches every element outside React's hidden streamed copy of the page. While Next streams a page, a late Suspense
 * boundary waits in a hidden segment until React swaps it in, so the streamed part is in the DOM twice for a moment.
 * React writes the segment as `<div hidden id="S:0">` or `<table hidden id="S:0">`, or inside a hidden table as
 * `<tbody>` / `<tr>` / `<colgroup id="S:0">`. An app's own `[hidden]` containers (wizard steps, fieldsets kept for
 * their values) carry no such id, so their elements still match.
 */
export const SHOWN_SELECTOR = ':not([hidden][id^="S:"] *):not([hidden] [id^="S:"] *)';

/**
 * `locator` without the elements of React's hidden streamed copy of the page. Elements hidden by CSS or inside the
 * app's own `[hidden]` containers still match, since a spec asserts on them. Wrap every page-level `locator` /
 * `getByText` / `getByLabel` / `getByPlaceholder` / `getByTestId` / `getByAltText` / `getByTitle` call; `getByRole`
 * already skips `hidden` subtrees, and a locator chained from a shown one stays inside it.
 */
export function shown(locator: Locator): Locator {
  return locator.and(locator.page().locator(SHOWN_SELECTOR));
}
