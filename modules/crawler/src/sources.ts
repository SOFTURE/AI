// Sources: what the app crawls, each with its own pacing, markers and parser. Defined in code (they carry a parse
// function) and handed to `crawlerJobQueues` for the jobs config and to `createCrawlerJobHandlers` for the worker.
import type { JobsOptionsInput } from "@softure-ai/jobs";
import { z } from "zod";
import type { CrawledPage, CrawlTask, ParseResult } from "./contract.js";

/** A source name: lowercase letters, digits, `_` and `-`, starting with a letter, at most 48 characters. */
export const SOURCE_NAME_PATTERN = /^[a-z][a-z0-9_-]{0,47}$/;
/** The jobs queue of a source: `crawl.<source>`. */
export const QUEUE_PREFIX = "crawl.";

/** Fragments of the final URL that mean the source refused the crawler (a CAPTCHA or challenge page). */
export const DEFAULT_BLOCK_URL_MARKERS: readonly string[] = ["/sorry/", "captcha", "cf-challenge", "/cdn-cgi/challenge"];
/** Visible page text that means the source refused the crawler. */
export const DEFAULT_BLOCK_TEXT_MARKERS: readonly string[] = [
  "unusual traffic",
  "verify you are human",
  "are you a robot",
  "complete the captcha",
  "solve the captcha",
];
/** Raw HTML fragments of a challenge page (Cloudflare's), which shows no telling text. */
export const DEFAULT_BLOCK_HTML_MARKERS: readonly string[] = ["cf_chl_opt", "cf-challenge"];
/** HTTP statuses that mean the source refused the crawler. */
export const DEFAULT_BLOCK_STATUSES: readonly number[] = [429];
/** HTTP statuses that mean the page is gone. */
export const DEFAULT_UNAVAILABLE_STATUSES: readonly number[] = [404, 410];

export const BROWSER_RESOURCE_TYPES = ["image", "media", "font", "stylesheet"] as const;
export type BrowserResourceType = (typeof BROWSER_RESOURCE_TYPES)[number];

export type CrawlParser<TResult = unknown> = (page: CrawledPage, task: CrawlTask) => ParseResult<TResult> | Promise<ParseResult<TResult>>;

const HOUR_SECONDS = 60 * 60;

const markerList = z.array(z.string().trim().min(1).max(200)).max(100);
const statusList = z.array(z.number().int().min(100).max(599)).max(50);

const sourceSchema = z.strictObject({
  /** `http`: the guarded HTTP fetcher; `browser`: the Playwright fetcher the worker is given. */
  fetcher: z.enum(["http", "browser"]).default("http"),
  /** Pacing shared by every worker: one fetch, then none until `minGapMs` plus up to `jitterMs` at random. */
  pacing: z
    .strictObject({
      minGapMs: z.number().int().min(1).max(24 * 60 * 60 * 1000),
      jitterMs: z.number().int().min(0).max(60 * 60 * 1000).default(0),
    })
    .default({ minGapMs: 10_000, jitterMs: 5000 }),
  /** The most runs (claims of the source's jobs queue) in any hour; null: only the pacing limits it. */
  maxPerHour: z.number().int().min(1).max(100_000).nullable().default(null),
  /** Fetches of the source one worker runs at once. */
  concurrency: z.number().int().min(1).max(32).default(1),
  /** Failed fetches (an HTTP error, a refused URL, transients past `transientRetries`) before the task is `failed`. */
  maxAttempts: z.number().int().min(1).max(20).default(3),
  /** Transient failures (a timeout, a 5xx, a dropped connection) retried without counting as a failure. */
  transientRetries: z.number().int().min(0).max(50).default(5),
  /** The delay before a transient failure is tried again. */
  transientDelaySeconds: z.number().int().min(1).max(24 * 60 * 60).default(60),
  /** The hard limit of one fetch; past it the fetch is aborted and counted as a transient failure. */
  timeoutMs: z.number().int().min(1000).max(10 * 60_000).default(45_000),
  /** Honour robots.txt for this source; default the module's `robots.honour`. */
  robots: z.boolean().optional(),
  block: z
    .strictObject({
      /** Added to `DEFAULT_BLOCK_URL_MARKERS` (`replaceDefaults` drops those). */
      urls: markerList.default([]),
      /** Added to `DEFAULT_BLOCK_TEXT_MARKERS`: matched against the visible text, so a script tag never matches. */
      text: markerList.default([]),
      /** Added to `DEFAULT_BLOCK_HTML_MARKERS`: matched against the raw HTML. */
      html: markerList.default([]),
      /** Added to `DEFAULT_BLOCK_STATUSES`. */
      statuses: statusList.default([]),
      replaceDefaults: z.boolean().default(false),
      /** The pause after the first block; each further block in a row doubles it. */
      pauseSeconds: z.number().int().min(10).max(7 * 24 * 60 * 60).default(900),
      /** The longest pause. */
      maxPauseSeconds: z.number().int().min(10).max(7 * 24 * 60 * 60).default(6 * 60 * 60),
    })
    .prefault({}),
  unavailable: z
    .strictObject({
      /** Added to `DEFAULT_UNAVAILABLE_STATUSES`. */
      statuses: statusList.default([]),
      /** Fragments of the final URL of a gone or private page (a redirect to a login page). */
      urls: markerList.default([]),
      /** Visible text of a gone or private page ("this account is private"). */
      text: markerList.default([]),
    })
    .prefault({}),
  browser: z
    .strictObject({
      /** Resource types the browser does not load. */
      blockResources: z.array(z.enum(BROWSER_RESOURCE_TYPES)).default(["image", "media", "font"]),
      /** A CSS selector to wait for before the page is read; none: the load event. */
      waitForSelector: z.string().min(1).max(500).optional(),
      /** Scroll the page like a person before reading it (lazy lists): steps and the pause between them. */
      scroll: z
        .strictObject({
          steps: z.number().int().min(0).max(200).default(0),
          delayMs: z.number().int().min(0).max(30_000).default(700),
        })
        .prefault({}),
    })
    .prefault({}),
  parse: z.custom<CrawlParser>((value) => typeof value === "function", "must be a function (page, task) => ParseResult"),
});

export type CrawlSourceInput<TResult = unknown> = Omit<z.input<typeof sourceSchema>, "parse"> & { readonly parse: CrawlParser<TResult> };

/** A source after defaults, with its name and its jobs queue. */
export type CrawlSource = Omit<z.output<typeof sourceSchema>, "parse"> & {
  readonly name: string;
  readonly queue: string;
  readonly parse: CrawlParser;
};

/** Sources by name, as `defineCrawlSources` returns them. */
export type CrawlSources = Readonly<Record<string, CrawlSource>>;

/**
 * Checks the app's sources and fills in the defaults. Throws on an invalid name or option: a source is code, so a
 * mistake is a bug found at startup.
 *
 *   export const sources = defineCrawlSources({
 *     listings: { fetcher: "browser", pacing: { minGapMs: 20_000, jitterMs: 10_000 }, maxPerHour: 120, parse: parseListing },
 *   });
 */
export function defineCrawlSources(input: Readonly<Record<string, CrawlSourceInput<never> | CrawlSourceInput>>): CrawlSources {
  const sources: Record<string, CrawlSource> = {};
  for (const [name, source] of Object.entries(input)) {
    if (!SOURCE_NAME_PATTERN.test(name)) {
      throw new Error(`@softure-ai/crawler: source name "${name}" must match ${String(SOURCE_NAME_PATTERN)}`);
    }
    const parsed = sourceSchema.safeParse(source);
    if (!parsed.success) {
      const paths = parsed.error.issues.map((issue) => `${issue.path.map(String).join(".") || "(root)"}: ${issue.message}`).join("; ");
      throw new Error(`@softure-ai/crawler: source "${name}" is invalid: ${paths}`);
    }
    if (parsed.data.block.maxPauseSeconds < parsed.data.block.pauseSeconds) {
      throw new Error(`@softure-ai/crawler: source "${name}": block.maxPauseSeconds must be at least block.pauseSeconds`);
    }
    sources[name] = { ...parsed.data, name, queue: `${QUEUE_PREFIX}${name}`, parse: parsed.data.parse };
  }
  if (Object.keys(sources).length === 0) throw new Error("@softure-ai/crawler: defineCrawlSources needs at least one source");
  return sources;
}

type JobQueuesInput = NonNullable<JobsOptionsInput["queues"]>;

/**
 * The jobs queues of the sources, to spread into `jobs({ queues: { ...crawlerJobQueues(sources) } })`: one queue per
 * source (`crawl.<source>`) with its pacing, hourly cap (`maxPerHour`, a rolling hour) and concurrency. The job's attempts cover the task's own failures and its
 * transient retries; the crawler fails the job when the task's own limits are used. The lease covers one fetch.
 */
export function crawlerJobQueues(sources: CrawlSources): JobQueuesInput {
  const queues: Record<string, JobQueuesInput[string]> = {};
  for (const source of Object.values(sources)) {
    queues[source.queue] = {
      concurrency: source.concurrency,
      maxAttempts: source.maxAttempts + source.transientRetries + 1,
      backoff: { baseSeconds: 30, maxSeconds: 3600 },
      leaseSeconds: Math.max(60, Math.ceil(source.timeoutMs / 1000) * 2),
      rateLimit: {
        minGapMs: source.pacing.minGapMs,
        jitterMs: source.pacing.jitterMs,
        ...(source.maxPerHour === null ? {} : { max: source.maxPerHour, perSeconds: HOUR_SECONDS }),
      },
      shutdown: "release",
    };
  }
  return queues;
}

/** The source of a crawl queue name, or null for another queue. */
export function getSourceOfQueue(sources: CrawlSources, queue: string): CrawlSource | null {
  if (!queue.startsWith(QUEUE_PREFIX)) return null;
  const name = queue.slice(QUEUE_PREFIX.length);
  return Object.hasOwn(sources, name) ? (sources[name] ?? null) : null;
}

/** The block markers of a source with the defaults applied. */
export function getBlockMarkers(source: CrawlSource): { urls: readonly string[]; text: readonly string[]; html: readonly string[]; statuses: readonly number[] } {
  const { block } = source;
  if (block.replaceDefaults) return { urls: block.urls, text: block.text, html: block.html, statuses: block.statuses };
  return {
    urls: [...DEFAULT_BLOCK_URL_MARKERS, ...block.urls],
    text: [...DEFAULT_BLOCK_TEXT_MARKERS, ...block.text],
    html: [...DEFAULT_BLOCK_HTML_MARKERS, ...block.html],
    statuses: [...DEFAULT_BLOCK_STATUSES, ...block.statuses],
  };
}
