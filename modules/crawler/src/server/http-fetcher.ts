// The HTTP fetcher: one GET through `@softure-ai/security`'s guarded page fetch (every redirect checked against
// private and loopback addresses, one time limit, a capped body, the declared charset), and the robots.txt check that
// every source honours unless it opts out.
import { fetchGuardedPage, type GuardedPageResult, type GuardedRequestSeam } from "@softure-ai/security/server";
import type { CrawlFetcher, CrawlFetchOutcome } from "../fetcher.js";
import type { CrawlerOptions } from "../options.js";
import { ALLOW_ALL, DISALLOW_ALL, estimateRobotsBytes, getProductToken, isPathAllowed, parseRobots, type RobotsRules } from "./robots.js";

/** Test seam: reach a fixture server on loopback (`isAllowedAddress: () => true`). */
export type CrawlerHttpSeam = GuardedRequestSeam;

const ROBOTS_MAX_BYTES = 512 * 1024;
const ROBOTS_TIMEOUT_MS = 10_000;
const ROBOTS_CACHE_MAX_ENTRIES = 1000;
const ROBOTS_CACHE_MAX_BYTES = 32 * 1024 * 1024;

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

/** What robots.txt says about a URL; `unreachable`: robots.txt could not be read (5xx, a timeout, a network failure). */
export type RobotsVerdict = "allowed" | "disallowed" | "unreachable";

export interface RobotsChecker {
  /**
   * What the site's robots.txt says about `url`; a missing robots.txt allows it. Optional for an app's own checker:
   * without it the crawler reads `isAllowed`.
   */
  readonly check?: (url: string, userAgent: string) => Promise<RobotsVerdict>;
  /** Whether the crawler may fetch `url` now; false while robots.txt cannot be reached (RFC 9309 §2.3.1.4). */
  readonly isAllowed: (url: string, userAgent: string) => Promise<boolean>;
}

export interface RobotsCheckerOptions {
  readonly http: HttpOptions;
  readonly cacheSeconds: number;
  readonly now: () => number;
  /** The most origins kept in memory; the oldest is dropped first. Default 1000. */
  readonly maxEntries?: number;
  /** The most memory the kept rules may take, estimated in bytes; the oldest origin is dropped first. Default 32 MiB. */
  readonly maxCacheBytes?: number;
}

/** A read robots.txt (`rules`), or one that could not be reached (`null`, never stored). */
interface RobotsEntry {
  readonly rules: RobotsRules | null;
  readonly expiresAt: number;
  readonly bytes: number;
}

interface RobotsCache {
  readonly entries: Map<string, RobotsEntry>;
  bytes: number;
}

/**
 * robots.txt per origin and user agent, kept in memory for `cacheSeconds`; an unreachable one is not kept, so the next
 * check reads it again.
 * Expired entries are dropped when a new one is stored, and past `maxEntries` or `maxCacheBytes` the oldest go first,
 * so a crawl over many sites does not grow the worker's memory. Checks of one origin that start together share one read.
 */
export function createRobotsChecker(options: RobotsCheckerOptions, seam: CrawlerHttpSeam = {}): Required<RobotsChecker> {
  const limits = { maxEntries: Math.max(1, options.maxEntries ?? ROBOTS_CACHE_MAX_ENTRIES), maxBytes: Math.max(1, options.maxCacheBytes ?? ROBOTS_CACHE_MAX_BYTES) };
  const cache: RobotsCache = { entries: new Map(), bytes: 0 };
  const inFlight = new Map<string, Promise<RobotsEntry>>();
  const load = async (origin: string, userAgent: string): Promise<RobotsRules | null> => {
    const result = await fetchGuardedPage(
      `${origin}/robots.txt`,
      { timeoutMs: ROBOTS_TIMEOUT_MS, maxBytes: ROBOTS_MAX_BYTES, userAgent, allowedPorts: options.http.allowedPorts, accept: "text/plain,*/*;q=0.5" },
      seam,
    );
    if (!result.ok) {
      if (result.error === "security.outbound_timeout" || result.error === "security.outbound_failed") return null;
      // A host the guard refuses (a private address, a port not allowed) has no robots.txt to honour. Both fetchers
      // refuse it too (the browser's through its guarded proxy) and the task fails with `crawler.invalid_url`.
      return ALLOW_ALL;
    }
    const { status } = result.value;
    if (status >= 500) return null;
    if (status === 401 || status === 403) return DISALLOW_ALL;
    if (status < 200 || status >= 300) return ALLOW_ALL;
    return parseRobots(decode(result.value.body, result.value.charset), getProductToken(userAgent));
  };
  const readEntry = (key: string, origin: string, userAgent: string): Promise<RobotsEntry> => {
    const pending = inFlight.get(key);
    if (pending !== undefined) return pending;
    const reading = (async () => {
      const rules = await load(origin, userAgent);
      const now = options.now();
      const entry: RobotsEntry = { rules, expiresAt: now + options.cacheSeconds * 1000, bytes: rules === null ? 0 : estimateRobotsBytes(rules) };
      // An unreachable robots.txt is not kept: the next check (the task's next try) reads it again.
      if (rules !== null) storeEntry(cache, { key, entry, now, limits });
      return entry;
    })().finally(() => inFlight.delete(key));
    inFlight.set(key, reading);
    return reading;
  };
  const check = async (url: string, userAgent: string): Promise<RobotsVerdict> => {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return "allowed"; // The fetcher refuses an invalid URL with its own code.
    }
    const key = `${parsed.origin} ${userAgent}`;
    const cached = cache.entries.get(key);
    const entry = cached !== undefined && cached.expiresAt > options.now() ? cached : await readEntry(key, parsed.origin, userAgent);
    if (entry.rules === null) return "unreachable";
    return isPathAllowed(entry.rules, `${parsed.pathname}${parsed.search}`) ? "allowed" : "disallowed";
  };
  return { check, isAllowed: async (url, userAgent) => (await check(url, userAgent)) === "allowed" };
}

/** Stores `entry` as the newest, after dropping expired entries and, past the limits, the oldest ones. */
function storeEntry(
  cache: RobotsCache,
  input: { readonly key: string; readonly entry: RobotsEntry; readonly now: number; readonly limits: { readonly maxEntries: number; readonly maxBytes: number } },
): void {
  const drop = (key: string) => {
    const entry = cache.entries.get(key);
    if (entry === undefined) return;
    cache.entries.delete(key);
    cache.bytes -= entry.bytes;
  };
  drop(input.key);
  for (const [key, entry] of cache.entries) {
    if (entry.expiresAt <= input.now) drop(key);
  }
  for (const key of cache.entries.keys()) {
    if (cache.entries.size < input.limits.maxEntries && cache.bytes + input.entry.bytes <= input.limits.maxBytes) break;
    drop(key);
  }
  cache.entries.set(input.key, input.entry);
  cache.bytes += input.entry.bytes;
}
