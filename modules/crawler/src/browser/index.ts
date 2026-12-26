// The Playwright fetcher: Chromium with one persistent profile per source (cookies and consent screens survive between
// fetches, like one person's browser), the source's resource blocking, an optional wait for a selector, a person-like
// scroll for lazy lists, and the crawler's hard time limit. `playwright` is an optional peer dependency, imported on
// the first fetch, so an app that only fetches over HTTP never loads it. Every connection of the browser goes through a
// local guarded proxy (./guarded-proxy.ts): only public addresses on allowed ports, redirects and subresources included.
import { join } from "node:path";
import type { BrowserContext, Page } from "playwright";
import type { CrawlFetcher, CrawlFetchOutcome, CrawlFetchRequest } from "../fetcher.js";
import { checkBrowserUrl, startGuardedProxy, type GuardedProxy, type GuardedProxySeam, type UrlReach } from "./guarded-proxy.js";

export { checkBrowserUrl, startGuardedProxy, type GuardedProxy, type GuardedProxyOptions, type GuardedProxySeam, type UrlReach } from "./guarded-proxy.js";

export interface PlaywrightFetcherOptions {
  /** The folder of the browser profiles: one subfolder per source, kept between runs. */
  readonly profilesDir: string;
  /** Default true. */
  readonly headless?: boolean;
  /** A Chromium of the app's own (a system Chrome); default Playwright's build. */
  readonly executablePath?: string;
  readonly viewport?: { readonly width: number; readonly height: number };
  /** The browser's locale (`pl-PL`); default Playwright's. */
  readonly locale?: string;
  /** `waitUntil` of the navigation; default `domcontentloaded`. */
  readonly waitUntil?: "load" | "domcontentloaded" | "networkidle";
  /** The random source of the scroll's steps, in [0, 1); tests pass a fixed one. */
  readonly random?: () => number;
  /** Ports a page, a redirect or a subresource may name, explicitly or through its scheme; default 80 and 443. */
  readonly allowedPorts?: readonly number[];
}

/** Test seam: reach a fixture server on loopback (`loopbackHttpSeam` from `/testing` fits). */
export type PlaywrightFetcherSeam = GuardedProxySeam;

const DEFAULT_ALLOWED_PORTS: readonly number[] = [80, 443];
/** Keeps WebRTC's UDP on the proxy, so page scripts cannot reach private addresses past it. */
const WEBRTC_ON_PROXY = "--force-webrtc-ip-handling-policy=disable_non_proxied_udp";

export interface PlaywrightFetcher extends CrawlFetcher {
  /** Closes every source's browser; the worker calls it on shutdown. */
  readonly close: () => Promise<void>;
}

/** What the scroll helper needs of a page: Playwright's `Page` fits. */
export interface ScrollablePage {
  readonly mouse: { wheel(deltaX: number, deltaY: number): Promise<void> };
  waitForTimeout(timeout: number): Promise<void>;
}

/**
 * Scrolls like a person: `steps` wheel turns of 300 to 900 pixels, a pause of `delayMs` give or take a half between
 * them, now and then a short way back up.
 */
export async function scrollLikePerson(page: ScrollablePage, options: { readonly steps: number; readonly delayMs: number; readonly random?: () => number }): Promise<void> {
  const random = options.random ?? Math.random;
  for (let step = 0; step < options.steps; step += 1) {
    const isBack = step > 0 && random() < 0.15;
    const distance = Math.round(300 + random() * 600);
    await page.mouse.wheel(0, isBack ? -Math.round(distance / 3) : distance);
    await page.waitForTimeout(Math.round(options.delayMs * (0.5 + random())));
  }
}

type Playwright = typeof import("playwright");

/**
 * A Playwright fetcher. Never throws for a page: a navigation error or a crashed browser is a transient failure, and a
 * URL the address guard refuses (a private or loopback address, a port outside `allowedPorts`), also after a
 * redirect, is `crawler.invalid_url`.
 */
export function createPlaywrightFetcher(options: PlaywrightFetcherOptions, seam: PlaywrightFetcherSeam = {}): PlaywrightFetcher {
  let playwright: Promise<Playwright> | undefined;
  let proxy: Promise<GuardedProxy> | undefined;
  const contexts = new Map<string, Promise<BrowserContext>>();
  const guard = { allowedPorts: options.allowedPorts ?? DEFAULT_ALLOWED_PORTS, ...seam };
  const getProxy = (): Promise<GuardedProxy> => {
    proxy ??= startGuardedProxy(guard);
    proxy.catch(() => (proxy = undefined));
    return proxy;
  };

  const getContext = (request: CrawlFetchRequest): Promise<BrowserContext> => {
    const existing = contexts.get(request.source.name);
    if (existing !== undefined) return existing;
    playwright ??= import("playwright");
    const opened = Promise.all([playwright, getProxy()]).then(async ([{ chromium }, { url }]) => {
      const context = await chromium.launchPersistentContext(join(options.profilesDir, request.source.name), {
        headless: options.headless ?? true,
        userAgent: request.userAgent,
        // `<-loopback>`: Chromium would otherwise send loopback past the proxy.
        proxy: { server: url, bypass: "<-loopback>" },
        args: [WEBRTC_ON_PROXY],
        ...(options.executablePath === undefined ? {} : { executablePath: options.executablePath }),
        ...(options.viewport === undefined ? {} : { viewport: options.viewport }),
        ...(options.locale === undefined ? {} : { locale: options.locale }),
      });
      // A browser that went away (a crash, an out-of-memory kill) is opened again on the next fetch.
      context.on("close", () => contexts.delete(request.source.name));
      return context;
    });
    contexts.set(request.source.name, opened);
    opened.catch(() => contexts.delete(request.source.name));
    return opened;
  };

  const fetchPage = async (request: CrawlFetchRequest): Promise<CrawlFetchOutcome> => {
    if (request.signal.aborted) return { kind: "failed", error: "crawler.timeout", isTransient: true };
    const reach = await checkBrowserUrl(request.url, guard);
    if (reach !== "allowed") return refusal(reach);
    let page: Page | undefined;
    const navigated: string[] = [];
    const closePage = () => void page?.close().catch(() => undefined);
    request.signal.addEventListener("abort", closePage, { once: true });
    try {
      const context = await getContext(request);
      page = await context.newPage();
      const mainFrame = page.mainFrame();
      page.on("request", (sent) => {
        if (sent.isNavigationRequest() && sent.frame() === mainFrame) navigated.push(sent.url());
      });
      const blocked = new Set<string>(request.source.browser.blockResources);
      if (blocked.size > 0) {
        await page.route("**/*", (route) => (blocked.has(route.request().resourceType()) ? route.abort() : route.fallback()));
      }
      const response = await page.goto(request.url, { waitUntil: options.waitUntil ?? "domcontentloaded", timeout: request.timeoutMs });
      const { waitForSelector, scroll } = request.source.browser;
      if (waitForSelector !== undefined) {
        // A page without the selector is still read: the parser or the markers say what it is.
        await page.waitForSelector(waitForSelector, { timeout: request.timeoutMs }).catch(() => undefined);
      }
      if (scroll.steps > 0) await scrollLikePerson(page, { steps: scroll.steps, delayMs: scroll.delayMs, ...(options.random === undefined ? {} : { random: options.random }) });
      const html = await page.content();
      return { kind: "page", status: response?.status() ?? 200, finalUrl: page.url(), html };
    } catch (error) {
      const isTimeout = request.signal.aborted || (error instanceof Error && error.name === "TimeoutError");
      if (isTimeout) return { kind: "failed", error: "crawler.timeout", isTransient: true };
      // A redirect the proxy refused fails the navigation: say so, rather than a failure worth another try.
      const hops = await Promise.all(navigated.map((url) => checkBrowserUrl(url, guard)));
      if (hops.includes("blocked")) return refusal("blocked");
      return { kind: "failed", error: "crawler.fetch_failed", isTransient: true };
    } finally {
      request.signal.removeEventListener("abort", closePage);
      closePage();
    }
  };

  return {
    fetch: fetchPage,
    close: async () => {
      const open = [...contexts.values()];
      contexts.clear();
      await Promise.all(open.map(async (context) => (await context.catch(() => null))?.close().catch(() => undefined)));
      const started = proxy;
      proxy = undefined;
      await (await started?.catch(() => null))?.close();
    },
  };
}

/** A URL the guard did not let through: `blocked` is permanent, `unresolved` (no address now) may pass on another try. */
function refusal(reach: Exclude<UrlReach, "allowed">): CrawlFetchOutcome {
  return reach === "blocked" ? { kind: "failed", error: "crawler.invalid_url", isTransient: false } : { kind: "failed", error: "crawler.fetch_failed", isTransient: true };
}
