// What a fetched page means for its task and its source: a block (the source refused: pause the source), a gone or
// private page (the task ends `unavailable`), a transient server failure (try again later), another HTTP error
// (a counted failure), or a page to store and parse.
import type { CrawledPage } from "../contract.js";
import { DEFAULT_UNAVAILABLE_STATUSES, getBlockMarkers, type CrawlSource } from "../sources.js";
import { getVisibleText } from "./page-text.js";

export type PageVerdict =
  | { readonly kind: "blocked"; readonly reason: string }
  | { readonly kind: "unavailable"; readonly reason: string }
  | { readonly kind: "transient"; readonly reason: string }
  | { readonly kind: "http_error"; readonly reason: string }
  | { readonly kind: "page" };

/**
 * Classifies a page. Order matters: a block is checked first (a challenge page often answers 403 or 503), then a gone
 * page, then server errors (5xx: transient) and other non-2xx statuses (a counted failure). The reason is a short code
 * for the task and the panel (`status:429`, `url:/sorry/`, `text:unusual traffic`), never page content.
 */
export function classifyPage(page: CrawledPage, source: CrawlSource): PageVerdict {
  const block = getBlockMarkers(source);
  const finalUrl = page.finalUrl.toLowerCase();
  const html = page.html.toLowerCase();
  let text: string | undefined;
  const visibleText = () => (text ??= getVisibleText(page.html));

  if (block.statuses.includes(page.status)) return { kind: "blocked", reason: `status:${String(page.status)}` };
  const blockUrl = findMarker(block.urls, (marker) => finalUrl.includes(marker));
  if (blockUrl !== null) return { kind: "blocked", reason: `url:${blockUrl}` };
  const blockHtml = findMarker(block.html, (marker) => html.includes(marker));
  if (blockHtml !== null) return { kind: "blocked", reason: `html:${blockHtml}` };
  const blockText = findMarker(block.text, (marker) => visibleText().includes(marker));
  if (blockText !== null) return { kind: "blocked", reason: `text:${blockText}` };

  const unavailableStatuses = [...DEFAULT_UNAVAILABLE_STATUSES, ...source.unavailable.statuses];
  if (unavailableStatuses.includes(page.status)) return { kind: "unavailable", reason: `status:${String(page.status)}` };
  const goneUrl = findMarker(source.unavailable.urls, (marker) => finalUrl.includes(marker));
  if (goneUrl !== null) return { kind: "unavailable", reason: `url:${goneUrl}` };
  const goneText = findMarker(source.unavailable.text, (marker) => visibleText().includes(marker));
  if (goneText !== null) return { kind: "unavailable", reason: `text:${goneText}` };

  if (page.status >= 500) return { kind: "transient", reason: `status:${String(page.status)}` };
  if (page.status < 200 || page.status >= 300) return { kind: "http_error", reason: `status:${String(page.status)}` };
  return { kind: "page" };
}

/** The first marker the test matches, lowercased and cut to fit a reason; null when none does. */
function findMarker(markers: readonly string[], matches: (marker: string) => boolean): string | null {
  for (const raw of markers) {
    const marker = raw.toLowerCase();
    if (matches(marker)) return marker.slice(0, 100);
  }
  return null;
}
