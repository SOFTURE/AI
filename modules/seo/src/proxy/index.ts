// The proxy piece of @softure-ai/seo: the Markdown version of every public page for agents
// (docs/02-module-standard.md §8). A GET or HEAD of a sitemap page whose `Accept` asks for Markdown
// (`prefersMarkdown`) is answered with the page's main content as Markdown; the page is rendered by a
// request to the app's own server, as an anonymous visitor sees it. It uses only Web `Request` and
// `Response`, so it chains in the app's `proxy.ts`, after the blog's own Markdown piece (which answers
// from the stored text) and before a route guard:
//
//   const pageMarkdown = createPageMarkdown(softureConfig);
//   export async function proxy(request: NextRequest) {
//     return (await blogMarkdown(request)) ?? (await pageMarkdown(request)) ?? guard(request) ?? NextResponse.next();
//   }
import { getModule, type SoftureConfig } from "@softure-ai/core";
import { prefersMarkdown } from "../accept.js";
import { MODULE_ID } from "../index.js";
import type { SeoOptions } from "../options.js";
import { htmlToMarkdown } from "../server/html-to-markdown.js";
import { buildCanonicalUrl, resolveSeoSettings, type SeoRoutes, type SeoSettings } from "../settings.js";
import { buildSitemap } from "../sitemap.js";

export { prefersMarkdown };

export type PageMarkdown = (request: Request) => Promise<Response | null>;

export interface PageMarkdownOptions {
  /**
   * Which paths have a Markdown version. By default exactly the sitemap's pages (the app's entries and the
   * contributors'), compared by canonical URL; pass a predicate to choose otherwise.
   */
  readonly paths?: (pathname: string) => boolean | Promise<boolean>;
  /**
   * How long the sitemap's pages and each page's Markdown answer are kept, in seconds; `0` reads the sitemap and
   * renders the page on every request. Default 60.
   */
  readonly cacheSeconds?: number;
  /**
   * Where the app's own server listens, for the internal render: `http://127.0.0.1:${PORT ?? 3000}` by default.
   * Not the request's URL: behind a reverse proxy that is the public host.
   */
  readonly selfOrigin?: string;
  /** More selectors to drop from the page, e.g. a footnote's back link (`htmlToMarkdown`'s `remove`). */
  readonly remove?: readonly string[];
  /** The element converted, `main` by default. */
  readonly root?: string;
  /** Where a failed render is reported; `console.error` by default. The page then answers the request. */
  readonly onError?: (message: string) => void;
  /**
   * The most bytes of a rendered page that are read, 5 MiB by default; a larger page is reported through `onError`
   * and left to the page.
   */
  readonly maxHtmlBytes?: number;
  /** The fetch used for the internal render; the global one by default (tests pass their own). */
  readonly fetch?: typeof fetch;
  /** The clock of the sitemap cache, in milliseconds; `Date.now` by default. */
  readonly now?: () => number;
}

/** Marks the internal render, so this piece never answers its own request. */
export const PAGE_MARKDOWN_HEADER = "x-softure-seo-markdown";

const DEFAULT_CACHE_SECONDS = 60;

const DEFAULT_MAX_HTML_BYTES = 5 * 1024 * 1024;

/** The most pages whose answer is kept at once. */
const MAX_CACHED_PAGES = 500;

/** A redirect of the render is answered as a redirect, so the agent follows it asking for Markdown again. */
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

/** The statuses whose HTML page is answered as Markdown, with the same status: the page and a missing page. */
const MARKDOWN_STATUSES = new Set([200, 404, 410]);

const MARKDOWN_HEADERS = {
  "content-type": "text/markdown; charset=utf-8",
  // One address, two representations. `private`: a shared cache must not hand Markdown to a browser.
  vary: "Accept",
  "cache-control": "private, max-age=0, must-revalidate",
};

function getConfiguredSettings(config: SoftureConfig): SeoSettings {
  const module = getModule(config, MODULE_ID);
  if (module === undefined) {
    throw new Error("@softure-ai/seo: the seo module is not enabled; add seo() to modules in softure.config.ts");
  }
  // The module factory parsed the options and declares both routes.
  return resolveSeoSettings(module.options as SeoOptions, { appOrigin: config.appOrigin, routes: module.routes as unknown as SeoRoutes });
}

/** The error's message and its cause's (`fetch` puts the refused connection there). No personal data here. */
function describeError(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  return error.cause instanceof Error ? `${error.message} (${error.cause.message})` : error.message;
}

/**
 * The render's `Location` as the visitor may follow it: resolved against the render's URL, and moved from the
 * app's own server to the public origin (behind a reverse proxy the server's address is not reachable).
 * Another site's address is kept. `null` without a usable `Location`.
 */
function getPublicLocation(location: string | null, renderUrl: URL, siteOrigin: string): string | null {
  if (location === null || !URL.canParse(location, renderUrl)) return null;
  const resolved = new URL(location, renderUrl);
  if (resolved.origin !== renderUrl.origin) return resolved.toString();
  return new URL(`${resolved.pathname}${resolved.search}${resolved.hash}`, siteOrigin).toString();
}

/** Whether the text is an origin alone (`http://127.0.0.1:3000`), the base the render's path is set on. */
function isHttpOrigin(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return (url.protocol === "http:" || url.protocol === "https:") && url.origin === value.replace(/\/$/, "");
}

function getDefaultSelfOrigin(): string {
  return `http://127.0.0.1:${process.env.PORT ?? "3000"}`;
}

/**
 * Whether a path is a sitemap page, the sitemap read at most once per `cacheSeconds`. The cache holds the
 * pending read, so concurrent requests share one run of the contributors.
 */
function createSitemapPaths(settings: SeoSettings, cacheSeconds: number, now: () => number): (pathname: string) => Promise<boolean> {
  let cached: { readonly urls: Promise<Set<string>>; readonly expiresAt: number } | null = null;
  return async (pathname) => {
    if (cached === null || now() >= cached.expiresAt) {
      const urls = buildSitemap(settings).then((entries) => new Set(entries.map((entry) => entry.url)));
      cached = { urls, expiresAt: now() + cacheSeconds * 1000 };
    }
    return (await cached.urls).has(buildCanonicalUrl(pathname, settings));
  };
}

/**
 * Answers a GET or HEAD of a sitemap page whose `Accept` asks for Markdown with the page's main element as
 * Markdown (`htmlToMarkdown`). A redirect of the render answers as the same redirect with its `Location` on the
 * public origin; a 404 or 410 HTML page answers as Markdown with its status. `null` for everything else, and
 * whenever the page does not render as such (not HTML, an error status): the page then answers the request
 * itself. A failure (the render, reading or converting the page, a page over `maxHtmlBytes`, no root element) is
 * reported through `onError` and also answers `null`. Each page's answer is kept for `cacheSeconds`.
 */
export function createPageMarkdown(config: SoftureConfig, options: PageMarkdownOptions = {}): PageMarkdown {
  const settings = getConfiguredSettings(config);
  const cacheSeconds = options.cacheSeconds ?? DEFAULT_CACHE_SECONDS;
  if (!Number.isFinite(cacheSeconds) || cacheSeconds < 0) {
    throw new Error(`@softure-ai/seo: createPageMarkdown cacheSeconds must be 0 or more, got ${String(cacheSeconds)}`);
  }
  const maxHtmlBytes = options.maxHtmlBytes ?? DEFAULT_MAX_HTML_BYTES;
  if (!Number.isSafeInteger(maxHtmlBytes) || maxHtmlBytes <= 0) {
    throw new Error(`@softure-ai/seo: createPageMarkdown maxHtmlBytes must be a whole number above 0, got ${String(maxHtmlBytes)}`);
  }
  const selfOrigin = options.selfOrigin ?? getDefaultSelfOrigin();
  if (!isHttpOrigin(selfOrigin)) {
    throw new Error(`@softure-ai/seo: createPageMarkdown selfOrigin must be an http or https origin, got ${selfOrigin}`);
  }
  const now = options.now ?? Date.now;
  const isPagePath = options.paths ?? createSitemapPaths(settings, cacheSeconds, now);
  const onError = options.onError ?? ((message: string) => console.error(message));
  const fetchPage = options.fetch ?? fetch;
  const renderPageOnce = createRenderCache((pathname) => renderPage(pathname, { settings, options, selfOrigin, fetchPage, maxHtmlBytes, onError }), {
    cacheSeconds,
    now,
    onError,
  });

  return async (request) => {
    if (request.method !== "GET" && request.method !== "HEAD") return null;
    if (request.headers.has(PAGE_MARKDOWN_HEADER)) return null;
    if (!prefersMarkdown(request.headers.get("accept"))) return null;
    const { pathname } = new URL(request.url);
    // `//host/x` is a valid pathname that `new URL(pathname, base)` reads as another host.
    if (pathname.startsWith("//")) return null;
    // `/x//` and `/x///` are one page in the canonical rule but would each take a slot of the render cache.
    if (/\/\/$/.test(pathname)) return null;
    try {
      if (!(await isPagePath(pathname))) return null;
    } catch (error) {
      onError(`@softure-ai/seo: deciding whether ${pathname} has a Markdown version failed: ${describeError(error)}`);
      return null;
    }

    const rendered = await renderPageOnce(pathname);
    if (rendered === null) return null;
    if (rendered.kind === "redirect") {
      return new Response(null, { status: rendered.status, headers: { location: rendered.location, vary: MARKDOWN_HEADERS.vary, "cache-control": MARKDOWN_HEADERS["cache-control"] } });
    }
    const { body } = rendered;
    const headers = { ...MARKDOWN_HEADERS, "x-markdown-tokens": String(Math.ceil(body.length / 4)) };
    return new Response(request.method === "HEAD" ? null : body, { status: rendered.status, headers });
  };
}

/** What the render of one page answers: its main element as Markdown with the page's status, or a redirect. */
type RenderedPage =
  | { readonly kind: "markdown"; readonly status: number; readonly body: string }
  | { readonly kind: "redirect"; readonly status: number; readonly location: string };

interface RenderPageOptions {
  readonly settings: SeoSettings;
  readonly options: PageMarkdownOptions;
  readonly selfOrigin: string;
  readonly fetchPage: typeof fetch;
  readonly maxHtmlBytes: number;
  readonly onError: (message: string) => void;
}

/**
 * Renders a page on the app's own server and converts it; `null` when the page has no Markdown answer (the
 * failure, when there is one, is reported). Every body it does not read is cancelled.
 */
async function renderPage(pathname: string, { settings, options, selfOrigin, fetchPage, maxHtmlBytes, onError }: RenderPageOptions): Promise<RenderedPage | null> {
  // The query is dropped: one Markdown per address.
  const target = new URL(selfOrigin);
  target.pathname = pathname;
  let page: Response;
  try {
    // Only these headers: no cookie and no authorization, so the render is the anonymous page and nothing
    // behind a session is reachable this way. That is also why one path has one answer, which may be kept.
    page = await fetchPage(target, {
      headers: { accept: "text/html", [PAGE_MARKDOWN_HEADER]: "1" },
      redirect: "manual",
      cache: "no-store",
    });
  } catch (error) {
    onError(`@softure-ai/seo: rendering ${pathname} as Markdown failed: ${describeError(error)}`);
    return null;
  }
  if (REDIRECT_STATUSES.has(page.status)) {
    await cancelBody(page);
    const location = getPublicLocation(page.headers.get("location"), target, settings.siteOrigin);
    return location === null ? null : { kind: "redirect", status: page.status, location };
  }
  if (!MARKDOWN_STATUSES.has(page.status) || !(page.headers.get("content-type") ?? "").includes("text/html")) {
    await cancelBody(page);
    return null;
  }

  let body: string | null;
  try {
    body = htmlToMarkdown(await readBoundedText(page, maxHtmlBytes), {
      root: options.root ?? "main",
      origin: settings.siteOrigin,
      url: buildCanonicalUrl(pathname, settings),
      remove: options.remove ?? [],
    });
  } catch (error) {
    onError(`@softure-ai/seo: converting ${pathname} to Markdown failed: ${describeError(error)}`);
    return null;
  }
  if (body === null) {
    onError(`@softure-ai/seo: page ${pathname} has no ${options.root ?? "main"} element, so it has no Markdown version`);
    return null;
  }
  return { kind: "markdown", status: page.status, body };
}

/** Releases a body that is not read; a body that already failed has nothing to release. */
async function cancelBody(response: Response): Promise<void> {
  await response.body?.cancel().catch(() => undefined);
}

/** The body as UTF-8 text, read only up to `maxBytes`: a larger body is cancelled and refused. */
async function readBoundedText(response: Response, maxBytes: number): Promise<string> {
  const tooLarge = new Error(`the page is larger than ${String(maxBytes)} bytes`);
  const declared = Number(response.headers.get("content-length") ?? Number.NaN);
  if (declared > maxBytes) {
    await cancelBody(response);
    throw tooLarge;
  }
  if (response.body === null) return "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw tooLarge;
    }
    text += decoder.decode(value, { stream: true });
  }
}

/**
 * Keeps each path's pending render for `cacheSeconds`, so concurrent and repeated requests share one render. The
 * key is the path the render fetches, never its canonical form: a variant the app redirects (a trailing slash)
 * keeps its own redirect and cannot stand in for the page. A render that ends without an answer, or rejects
 * (reported through `onError`), is dropped, so the next request tries again. At most `MAX_CACHED_PAGES` paths are
 * kept, the oldest dropped first. `cacheSeconds: 0` renders on every request.
 */
function createRenderCache(
  render: (pathname: string) => Promise<RenderedPage | null>,
  { cacheSeconds, now, onError }: { cacheSeconds: number; now: () => number; onError: (message: string) => void },
): (pathname: string) => Promise<RenderedPage | null> {
  const renderSafely = (pathname: string): Promise<RenderedPage | null> =>
    render(pathname).catch((error: unknown) => {
      onError(`@softure-ai/seo: rendering ${pathname} as Markdown failed: ${describeError(error)}`);
      return null;
    });
  if (cacheSeconds === 0) return renderSafely;
  const pages = new Map<string, { readonly page: Promise<RenderedPage | null>; readonly expiresAt: number }>();
  return (pathname) => {
    const key = pathname;
    const cached = pages.get(key);
    if (cached !== undefined && now() < cached.expiresAt) return cached.page;
    pages.delete(key);
    const page = renderSafely(pathname);
    const entry = { page, expiresAt: now() + cacheSeconds * 1000 };
    pages.set(key, entry);
    if (pages.size > MAX_CACHED_PAGES) {
      const oldest = pages.keys().next().value;
      if (oldest !== undefined) pages.delete(oldest);
    }
    void page.then((result) => {
      if (result === null && pages.get(key) === entry) pages.delete(key);
    });
    return page;
  };
}
