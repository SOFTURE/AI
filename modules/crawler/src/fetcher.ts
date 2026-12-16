// The fetcher contract: the HTTP fetcher (`/server`), the Playwright fetcher (`/browser`) and the fake browser of
// `/testing` all answer a page or a failure, never throw for a network problem.
import type { CrawlSource } from "./sources.js";

export interface CrawlFetchRequest {
  readonly url: string;
  readonly source: CrawlSource;
  readonly userAgent: string;
  /** The source's hard limit; the crawler also aborts `signal` when it passes. */
  readonly timeoutMs: number;
  /** Aborted at the hard limit, on a worker shutdown, a lost lease or an operator's cancel. */
  readonly signal: AbortSignal;
}

export type CrawlFetchOutcome =
  /** A page with any status: the crawler decides what a 404 or a 429 means. */
  | { readonly kind: "page"; readonly status: number; readonly finalUrl: string; readonly html: string }
  /**
   * No page. `transient`: a timeout, a dropped connection, a browser crash (tried again without counting); otherwise
   * the URL itself is refused (invalid, a private address) and the failure counts.
   */
  | { readonly kind: "failed"; readonly error: "crawler.timeout" | "crawler.fetch_failed" | "crawler.invalid_url"; readonly isTransient: boolean };

export interface CrawlFetcher {
  readonly fetch: (request: CrawlFetchRequest) => Promise<CrawlFetchOutcome>;
  /** Releases what the fetcher holds (browser contexts); the worker calls it on shutdown. */
  readonly close?: () => Promise<void>;
}
