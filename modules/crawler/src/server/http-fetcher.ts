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

/** robots.txt per origin, kept in memory for `cacheSeconds`. */
export function createRobotsChecker(options: { readonly http: HttpOptions; readonly cacheSeconds: number; readonly now: () => number }, seam: CrawlerHttpSeam = {}): RobotsChecker {
  const cache = new Map<string, { readonly rules: RobotsRules; readonly expiresAt: number }>();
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
        cache.set(key, entry);
      }
      return isPathAllowed(entry.rules, `${parsed.pathname}${parsed.search}`);
    },
  };
}
