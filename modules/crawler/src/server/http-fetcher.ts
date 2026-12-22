// The HTTP fetcher: one GET through `@softure-ai/security`'s guarded page fetch (every redirect checked against
// private and loopback addresses, one time limit, a capped body, the declared charset), and the robots.txt check that
// every source honours unless it opts out.
import { fetchGuardedPage, type GuardedPageResult, type GuardedRequestSeam } from "@softure-ai/security/server";
import type { CrawlFetcher, CrawlFetchOutcome } from "../fetcher.js";
import type { CrawlerOptions } from "../options.js";
import { ALLOW_ALL, DISALLOW_ALL, getProductToken, isPathAllowed, parseRobots, type RobotsRules } from "./robots.js";

/** Test seam: reach a fixture server on loopback (`isAllowedAddress: () => true`). */
export type CrawlerHttpSeam = GuardedRequestSeam;

const ROBOTS_MAX_BYTES = 512 * 1024;
const ROBOTS_TIMEOUT_MS = 10_000;
const ROBOTS_CACHE_MAX_ENTRIES = 1000;

type HttpOptions = CrawlerOptions["http"];

/** The guarded HTTP fetcher. Never throws: a refused URL is `crawler.invalid_url`, a timeout or network failure is transient. */
export function createHttpFetcher(http: HttpOptions, seam: CrawlerHttpSeam = {}): CrawlFetcher {
  return {
    fetch: async ({ url, userAgent, timeoutMs, signal }) => {
      if (signal.aborted) return { kind: "failed", error: "crawler.timeout", isTransient: true };
      const result = await fetchGuardedPage(
        url,
        { timeoutMs: Math.min(timeoutMs, http.timeoutMs), maxBytes: http.maxBytes, userAgent, allowedPorts: http.allowedPorts },
        seam,
      );
      return toOutcome(result);
    },
  };
}

function toOutcome(result: GuardedPageResult): CrawlFetchOutcome {
  if (!result.ok) {
    switch (result.error) {
      case "security.outbound_timeout":
        return { kind: "failed", error: "crawler.timeout", isTransient: true };
      case "security.outbound_failed":
        return { kind: "failed", error: "crawler.fetch_failed", isTransient: true };
      case "security.outbound_invalid_url":
      case "security.outbound_blocked":
      case "security.outbound_too_large":
        return { kind: "failed", error: "crawler.invalid_url", isTransient: false };
    }
  }
  const page = result.value;
  const html = decode(page.body, page.charset);
  return { kind: "page", status: page.status, finalUrl: page.finalUrl, html };
}

function decode(body: Uint8Array, charset: string | null): string {
  try {
    return new TextDecoder(charset ?? "utf-8").decode(body);
  } catch {
    // An unknown charset label: read it as UTF-8 rather than lose the page.
    return new TextDecoder("utf-8").decode(body);
  }
}

export interface RobotsChecker {
  /** Whether the crawler may fetch `url`; a robots.txt that cannot be read allows it. */
  readonly isAllowed: (url: string, userAgent: string) => Promise<boolean>;
}

export interface RobotsCheckerOptions {
  readonly http: HttpOptions;
  readonly cacheSeconds: number;
  readonly now: () => number;
  /** The most origins kept in memory; the oldest is dropped first. Default 1000. */
  readonly maxEntries?: number;
}

type RobotsCache = Map<string, { readonly rules: RobotsRules; readonly expiresAt: number }>;

/**
 * robots.txt per origin and user agent, kept in memory for `cacheSeconds`: an expired entry is dropped when a new one
 * is stored, and past `maxEntries` the oldest goes first, so a crawl over many sites does not grow the worker's memory.
 */
export function createRobotsChecker(options: RobotsCheckerOptions, seam: CrawlerHttpSeam = {}): RobotsChecker {
  const maxEntries = Math.max(1, options.maxEntries ?? ROBOTS_CACHE_MAX_ENTRIES);
  const cache: RobotsCache = new Map();
  const load = async (origin: string, userAgent: string): Promise<RobotsRules> => {
    const result = await fetchGuardedPage(
      `${origin}/robots.txt`,
      { timeoutMs: ROBOTS_TIMEOUT_MS, maxBytes: ROBOTS_MAX_BYTES, userAgent, allowedPorts: options.http.allowedPorts, accept: "text/plain,*/*;q=0.5" },
      seam,
    );
    if (!result.ok) return ALLOW_ALL;
    const { status } = result.value;
    if (status === 401 || status === 403) return DISALLOW_ALL;
    if (status < 200 || status >= 300) return ALLOW_ALL;
    return parseRobots(decode(result.value.body, result.value.charset), getProductToken(userAgent));
  };
  return {
    isAllowed: async (url, userAgent) => {
      let parsed: URL;
      try {
        parsed = new URL(url);
      } catch {
        return true; // The fetcher refuses an invalid URL with its own code.
      }
      const key = `${parsed.origin} ${userAgent}`;
      const now = options.now();
      let entry = cache.get(key);
      if (entry === undefined || entry.expiresAt <= now) {
        entry = { rules: await load(parsed.origin, userAgent), expiresAt: now + options.cacheSeconds * 1000 };
        storeEntry(cache, { key, entry, now: options.now(), maxEntries });
      }
      return isPathAllowed(entry.rules, `${parsed.pathname}${parsed.search}`);
    },
  };
}

/** Stores `entry` as the newest, after dropping expired entries and, at `maxEntries`, the oldest ones. */
function storeEntry(cache: RobotsCache, input: { readonly key: string; readonly entry: { readonly rules: RobotsRules; readonly expiresAt: number }; readonly now: number; readonly maxEntries: number }): void {
  cache.delete(input.key);
  for (const [key, entry] of cache) {
    if (entry.expiresAt <= input.now) cache.delete(key);
  }
  for (const key of cache.keys()) {
    if (cache.size < input.maxEntries) break;
    cache.delete(key);
  }
  cache.set(input.key, input.entry);
}
