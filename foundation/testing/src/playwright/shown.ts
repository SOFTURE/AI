import type { Locator } from "@playwright/test";

/**
 * Matches every element that is not inside a `[hidden]` subtree. While Next streams a page, a late Suspense boundary
 * waits in `<div hidden id="S:0">` until React swaps it in, so the streamed part is in the DOM twice for a moment.
 */
export const SHOWN_SELECTOR = ":not([hidden] *)";

/**
 * `locator` without the elements inside a `[hidden]` subtree (React's hidden streamed copy of the page). Elements
 * hidden by CSS still match, since a spec asserts on them. Wrap every page-level `locator` / `getByText` /
 * `getByLabel` / `getByPlaceholder` / `getByTestId` / `getByAltText` / `getByTitle` call; `getByRole` already skips
 * `hidden` subtrees, and a locator chained from a shown one stays inside it.
 */
export function shown(locator: Locator): Locator {
  return locator.and(locator.page().locator(SHOWN_SELECTOR));
}
