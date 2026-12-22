// What the crawler hands the app: a task, a fetched page, the outcomes a parser returns and the error codes. No
// user-facing copy here: the admin page translates codes through `messages`.
import type { Err, ErrorCode, Ok } from "@softure-ai/core";

export const CRAWL_TASK_STATUSES = ["pending", "done", "unavailable", "failed"] as const;
/**
 * `pending`: waiting for its fetch (also while its source is paused); `done`: fetched, its snapshot stored and parsed
 * (a parse error is kept as `parseError`); `unavailable`: the page is gone or private (404, 410, a marker, robots.txt),
 * not retried; `failed`: its failures used up.
 */
export type CrawlTaskStatus = (typeof CRAWL_TASK_STATUSES)[number];

export type CrawlerErrorCode =
  | "crawler.unknown_source"
  | "crawler.invalid_url"
  | "crawler.invalid_meta"
  | "crawler.task_not_found"
  | "crawler.blocked"
  | "crawler.unavailable"
  | "crawler.robots_disallowed"
  | "crawler.robots_unreachable"
  | "crawler.http_error"
  | "crawler.timeout"
  | "crawler.fetch_failed"
  | "crawler.transient"
  | "crawler.snapshot_failed";

/** A crawl task as the app and the parser see it. */
export interface CrawlTask {
  readonly id: string;
  readonly source: string;
  readonly url: string;
  /** What the app passed to `enqueueCrawl` (`meta`), as stored. */
  readonly meta: Readonly<Record<string, unknown>>;
  readonly status: CrawlTaskStatus;
  readonly failures: number;
  readonly transientFailures: number;
  /** The code of the last failure, block or unavailable reason; null after a clean fetch. */
  readonly lastError: string | null;
  readonly httpStatus: number | null;
  readonly finalUrl: string | null;
  /** The stored page in `files` (kind `crawler-snapshot`, gzipped HTML); null before the first fetch. */
  readonly snapshotFileId: string | null;
  readonly fetchedAt: Date | null;
  /** What the parser returned; null before a parse or after a parse error. */
  readonly result: unknown;
  readonly parseError: string | null;
  readonly parsedAt: Date | null;
  readonly createdAt: Date;
}

/** A page as the parser and the block check see it, fetched now or read back from its snapshot. */
export interface CrawledPage {
  /** The URL the task asked for. */
  readonly url: string;
  /** The URL the body came from, after redirects. */
  readonly finalUrl: string;
  readonly status: number;
  readonly html: string;
  readonly fetchedAt: Date;
  /** True when the page comes from a stored snapshot (`reparseSource`), not from a fetch. */
  readonly isSnapshot: boolean;
}

/** The parser says the page is gone or private: the task ends `unavailable`, not retried. */
export interface PageUnavailable {
  readonly ok: false;
  readonly outcome: "unavailable";
  readonly error: ErrorCode;
}

/** The parser recognized a block the markers missed: the source pauses and the task waits. */
export interface PageBlocked {
  readonly ok: false;
  readonly outcome: "blocked";
  readonly error: ErrorCode;
}

/** What a parser returns: `ok(value)`, `pageUnavailable(code)`, `pageBlocked(code)`, or an `Err` kept as `parseError`. */
export type ParseResult<T> = Ok<T> | PageUnavailable | PageBlocked | Err<ErrorCode>;

export function pageUnavailable(error: ErrorCode): PageUnavailable {
  return { ok: false, outcome: "unavailable", error };
}

export function pageBlocked(error: ErrorCode): PageBlocked {
  return { ok: false, outcome: "blocked", error };
}
