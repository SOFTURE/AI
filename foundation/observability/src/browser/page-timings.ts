import type { PageDevice, PageTiming, PageTimingEntry } from "../page-timings.js";
import { MAX_PAGE_TIMING_SECONDS } from "../page-timings.js";
import { matchRoutePattern } from "./route-pattern.js";

export type PageTimingsOptions = {
  /** The app's report route, same origin (e.g. `/page-timings`), served by `createPageTimingsRoute`. */
  url: string;
  /** The app's route patterns (`/reels/[reelId]`); a path that matches none is not reported. */
  routes: readonly string[];
  /** The media query of a phone-sized viewport. Default `(max-width: 768px)`. */
  phoneQuery?: string;
  /**
   * Whether the new screen has its content, checked once per frame after the path changed (e.g. no loading skeleton
   * left in the DOM). Default: always, so the screen counts as shown when the path changed.
   */
  isSettled?: () => boolean;
  /** How long a screen change may take before it is dropped unreported, in ms. Default 30,000. */
  settleTimeoutMs?: number;
  /** Entries kept before a report is sent at once. Default 20. */
  maxBatch?: number;
  /** How often waiting entries are sent, in ms. Default 60,000. */
  flushIntervalMs?: number;
};

export type PageTimings = {
  /** Tells the reporter which path the app now shows (call it on every path change, e.g. from `usePathname`). */
  shown(pathname: string): void;
  /** Starts a screen change the reporter cannot see as a link click (a `router.push` from a button). */
  markNavigation(pathname?: string): void;
  /** Sends the waiting entries now. */
  flush(): void;
  /** Removes the listeners and sends the waiting entries. */
  stop(): void;
};

const DEFAULT_PHONE_QUERY = "(max-width: 768px)";
const DEFAULT_SETTLE_TIMEOUT_MS = 30_000;
const DEFAULT_MAX_BATCH = 20;
const DEFAULT_FLUSH_INTERVAL_MS = 60_000;

type PendingNavigation = { readonly startedAt: number; readonly pathname: string | null };

/** The hard load is one per document, however often the reporter starts (React StrictMode starts effects twice). */
let isHardLoadReported = false;

/**
 * Measures the app's page loads in the browser and reports them to the app's route in batches: each hard load's time
 * to first byte, first contentful paint and load (Navigation Timing), and each screen change inside the app, from the
 * link click (or `popstate`, or `markNavigation`) to the first painted frame where `isSettled` holds on the new path.
 * Entries carry the route pattern, the device kind and seconds; nothing else leaves the page. Batches go out by
 * `navigator.sendBeacon` (with the page's cookies), or `fetch` with `keepalive` when the beacon is refused.
 */
export function startPageTimings(options: PageTimingsOptions): PageTimings {
  const settleTimeoutMs = options.settleTimeoutMs ?? DEFAULT_SETTLE_TIMEOUT_MS;
  const maxBatch = options.maxBatch ?? DEFAULT_MAX_BATCH;
  const isSettled = options.isSettled ?? (() => true);
  const buffer: PageTimingEntry[] = [];
  let pending: PendingNavigation | null = null;
  let isStopped = false;
  const cancels = new Set<() => void>();

  const readDevice = (): PageDevice =>
    typeof window.matchMedia === "function" && window.matchMedia(options.phoneQuery ?? DEFAULT_PHONE_QUERY).matches ? "phone" : "desk";

  const flush = (): void => {
    if (buffer.length === 0) return;
    sendReport(options.url, JSON.stringify({ entries: buffer.splice(0) }));
  };

  const record = (pathname: string, timing: PageTiming, milliseconds: number): void => {
    const route = matchRoutePattern(pathname, options.routes);
    if (route === null || !Number.isFinite(milliseconds) || milliseconds < 0) return;
    const seconds = Math.min(milliseconds / 1000, MAX_PAGE_TIMING_SECONDS);
    buffer.push({ route, device: readDevice(), timing, seconds });
    if (buffer.length >= maxBatch) flush();
  };

  const recordHardLoad = (): void => {
    if (isStopped || isHardLoadReported) return;
    const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    if (navigation === undefined || navigation.loadEventEnd <= 0) return;
    isHardLoadReported = true;
    // The document's own URL: the reporter may start after the app moved on (a sign-in page that routed into the app).
    const { pathname } = new URL(navigation.name, window.location.href);
    record(pathname, "ttfb", navigation.responseStart);
    record(pathname, "load", navigation.loadEventEnd);
    const paint = performance.getEntriesByName("first-contentful-paint")[0];
    if (paint !== undefined) record(pathname, "fcp", paint.startTime);
    else waitForFirstContentfulPaint(pathname);
  };

  // A page that shows a launch screen over its content (a phone) can paint its first content after `load`.
  const waitForFirstContentfulPaint = (pathname: string): void => {
    if (typeof PerformanceObserver !== "function") return;
    const observer = new PerformanceObserver((list) => {
      const paint = list.getEntriesByName("first-contentful-paint")[0];
      if (paint === undefined) return;
      stopObserving();
      record(pathname, "fcp", paint.startTime);
    });
    const stopObserving = (): void => {
      observer.disconnect();
      cancels.delete(stopObserving);
    };
    cancels.add(stopObserving);
    observer.observe({ type: "paint", buffered: true });
  };

  // `loadEventEnd` is set once the load handlers finished: read it in a task after `load`.
  const onLoad = (): void => {
    window.setTimeout(recordHardLoad, 0);
  };

  const onClick = (event: MouseEvent): void => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const target = event.target instanceof Element ? event.target.closest("a[href]") : null;
    if (!(target instanceof HTMLAnchorElement)) return;
    if ((target.target !== "" && target.target !== "_self") || target.hasAttribute("download")) return;
    const url = new URL(target.href, window.location.href);
    if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
    pending = { startedAt: performance.now(), pathname: url.pathname };
  };

  const onPopState = (): void => {
    pending = { startedAt: performance.now(), pathname: null };
  };

  const onVisibilityChange = (): void => {
    if (document.visibilityState === "hidden") flush();
  };

  const waitUntilSettled = (pathname: string, startedAt: number): void => {
    let frame = 0;
    const timeout = window.setTimeout(() => cancel(), settleTimeoutMs);
    const cancel = (): void => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timeout);
      cancels.delete(cancel);
    };
    cancels.add(cancel);
    const check = (): void => {
      if (!isSettled()) {
        frame = window.requestAnimationFrame(check);
        return;
      }
      // The settled frame is painted once the next frame starts.
      frame = window.requestAnimationFrame(() => {
        cancel();
        record(pathname, "screen", performance.now() - startedAt);
      });
    };
    frame = window.requestAnimationFrame(check);
  };

  const shown = (pathname: string): void => {
    if (isStopped || pending === null) return;
    if (pending.pathname !== null && pending.pathname !== pathname) return;
    const { startedAt } = pending;
    pending = null;
    if (performance.now() - startedAt > settleTimeoutMs) return;
    waitUntilSettled(pathname, startedAt);
  };

  const interval = window.setInterval(flush, options.flushIntervalMs ?? DEFAULT_FLUSH_INTERVAL_MS);
  document.addEventListener("click", onClick, true);
  document.addEventListener("visibilitychange", onVisibilityChange);
  window.addEventListener("popstate", onPopState);
  window.addEventListener("pagehide", flush);
  if (document.readyState === "complete") onLoad();
  else window.addEventListener("load", onLoad, { once: true });

  return {
    shown,
    markNavigation: (pathname) => {
      pending = { startedAt: performance.now(), pathname: pathname ?? null };
    },
    flush,
    stop: () => {
      if (isStopped) return;
      isStopped = true;
      window.clearInterval(interval);
      for (const cancel of [...cancels]) cancel();
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("load", onLoad);
      flush();
    },
  };
}

/**
 * Sends one report: the beacon when the browser takes it, else a `fetch` that outlives the page. A report that cannot
 * be sent is dropped on purpose: a lost timing costs one sample, and retrying would hold the page's network.
 */
function sendReport(url: string, body: string): void {
  const isQueued = typeof navigator.sendBeacon === "function" && navigator.sendBeacon(url, new Blob([body], { type: "application/json" }));
  if (isQueued) return;
  void fetch(url, { method: "POST", body, headers: { "content-type": "application/json" }, keepalive: true, credentials: "same-origin" }).catch(() => undefined);
}

