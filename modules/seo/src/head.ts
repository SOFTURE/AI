// The <head> of a page for a site that renders it itself (a static build, a prerender script):
// title, description, canonical, Open Graph, Twitter card, robots and JSON-LD, on the same canonical
// rule as the sitemap. A structured tag list for a head manager, or one escaped HTML string.
import { buildCanonicalUrl, type SeoSettings } from "./settings.js";

export interface SeoPageImage {
  /** An absolute http(s) URL, or a path on the site made absolute on its origin (a file: no trailing-slash rule). */
  readonly url: string;
  readonly alt?: string;
  readonly width?: number;
  readonly height?: number;
}

export interface SeoPage {
  readonly title: string;
  readonly description?: string;
  /** The page's path; its canonical URL and `og:url` drop query and hash and follow the trailing-slash rule. */
  readonly path: string;
  /** `og:type`; `website` when left out. */
  readonly type?: "website" | "article";
  readonly siteName?: string;
  /** `og:locale`, e.g. `en_US`. */
  readonly locale?: string;
  readonly image?: SeoPageImage;
  readonly twitter?: {
    /** `summary_large_image` when the page has an image, `summary` without one. */
    readonly card?: "summary" | "summary_large_image";
    readonly site?: string;
    readonly creator?: string;
  };
  /** Adds `<meta name="robots" content="noindex">`; leave the page out of the sitemap too. */
  readonly noindex?: boolean;
  /** One schema.org object or a list; each becomes its own `application/ld+json` script. */
  readonly jsonLd?: unknown;
}

export type SeoHeadTag =
  | { readonly tag: "title"; readonly text: string }
  | { readonly tag: "meta"; readonly attribute: "name" | "property"; readonly key: string; readonly content: string }
  | { readonly tag: "link"; readonly rel: "canonical"; readonly href: string }
  | { readonly tag: "script"; readonly type: "application/ld+json"; readonly json: string };

const HTML_ESCAPES: Readonly<Record<string, string>> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** The page's head tags in a fixed order. Throws on an empty title, a path off the site or a bad image URL. */
export function buildSeoHeadTags(page: SeoPage, settings: Pick<SeoSettings, "siteOrigin" | "trailingSlash">): SeoHeadTag[] {
  if (page.title.trim() === "") {
    throw new Error("buildSeoHeadTags: the title is empty");
  }
  const url = buildCanonicalUrl(page.path, settings);
  const image = page.image === undefined ? null : { ...page.image, url: getImageUrl(page.image.url, settings.siteOrigin) };
  const property = (key: string, content: string | number | undefined): SeoHeadTag[] =>
    content === undefined ? [] : [{ tag: "meta", attribute: "property", key, content: String(content) }];
  const name = (key: string, content: string | undefined): SeoHeadTag[] =>
    content === undefined ? [] : [{ tag: "meta", attribute: "name", key, content }];

  return [
    { tag: "title", text: page.title },
    ...name("description", page.description),
    { tag: "link", rel: "canonical", href: url },
    ...name("robots", page.noindex === true ? "noindex" : undefined),
    ...property("og:type", page.type ?? "website"),
    ...property("og:url", url),
    ...property("og:title", page.title),
    ...property("og:description", page.description),
    ...property("og:site_name", page.siteName),
    ...property("og:locale", page.locale),
    ...property("og:image", image?.url),
    ...property("og:image:alt", image?.alt),
    ...property("og:image:width", image?.width),
    ...property("og:image:height", image?.height),
    ...name("twitter:card", page.twitter?.card ?? (image === null ? "summary" : "summary_large_image")),
    ...name("twitter:site", page.twitter?.site),
    ...name("twitter:creator", page.twitter?.creator),
    ...name("twitter:title", page.title),
    ...name("twitter:description", page.description),
    ...name("twitter:image", image?.url),
    ...name("twitter:image:alt", image?.alt),
    ...toJsonLdList(page.jsonLd).map((data): SeoHeadTag => ({ tag: "script", type: "application/ld+json", json: serializeJsonLd(data) })),
  ];
}

/** The tags as HTML, one per line, every value escaped: ready to inject into a prerendered `<head>`. */
export function renderSeoHeadTags(tags: readonly SeoHeadTag[]): string {
  return tags.map(renderTag).join("\n");
}

/** `buildSeoHeadTags` rendered as HTML. */
export function renderSeoHead(page: SeoPage, settings: Pick<SeoSettings, "siteOrigin" | "trailingSlash">): string {
  return renderSeoHeadTags(buildSeoHeadTags(page, settings));
}

/** JSON for a `<script type="application/ld+json">`: `<` is escaped, so no value can close the tag. */
export function serializeJsonLd(data: unknown): string {
  // `JSON.stringify` returns undefined for undefined, a function or a symbol, whatever its type says.
  const json = JSON.stringify(data) as string | undefined;
  if (json === undefined) {
    throw new Error("serializeJsonLd: the data has no JSON form");
  }
  return json.replace(/</g, "\\u003c");
}

function renderTag(tag: SeoHeadTag): string {
  switch (tag.tag) {
    case "title":
      return `<title>${escapeHtml(tag.text)}</title>`;
    case "meta":
      return `<meta ${tag.attribute}="${escapeHtml(tag.key)}" content="${escapeHtml(tag.content)}">`;
    case "link":
      return `<link rel="${tag.rel}" href="${escapeHtml(tag.href)}">`;
    case "script":
      // Already escaped by serializeJsonLd; HTML escaping would break the JSON.
      return `<script type="${tag.type}">${tag.json}</script>`;
  }
}

function getImageUrl(url: string, siteOrigin: string): string {
  if (url.startsWith("/") && !url.startsWith("//")) {
    return new URL(url, siteOrigin).toString();
  }
  if (/^https?:\/\//i.test(url)) {
    return new URL(url).toString();
  }
  throw new Error(`buildSeoHeadTags: the image URL "${url}" is neither an http(s) URL nor a path on the site`);
}

function toJsonLdList(jsonLd: unknown): readonly unknown[] {
  if (jsonLd === undefined) {
    return [];
  }
  return Array.isArray(jsonLd) ? jsonLd : [jsonLd];
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => HTML_ESCAPES[character] ?? character);
}
