// Public API of @softure-ai/crawler: the module factory for softure.config.ts, sources and their jobs queues, the
// parser's outcomes, types and messages. Enqueueing, the worker's handlers, re-parsing and the overview are in
// `/server`, the Playwright fetcher in `/browser`, the admin page in `/next` and `/ui`, test helpers in `/testing`.
import { defineModule, resolveMigrationsDir } from "@softure-ai/core";
import { crawlerMessages } from "./messages/index.js";
import { crawlerOptionsSchema } from "./options.js";

export const MODULE_ID = "crawler";

/**
 * Enables the crawler in `softure.config.ts`: `crawler({ userAgent: "Mozilla/5.0 (compatible; acme-bot; +https://acme.example/bot)" })`,
 * next to `jobs({ queues: { ...crawlerJobQueues(sources) } })` and `files({ storage })`.
 */
export const crawler = defineModule({
  manifest: {
    id: MODULE_ID,
    version: "0.1.1",
    runtimes: ["node"],
    dependsOn: { jobs: "^0.1.22", files: "^0.14.1", security: "^0.2.18?" },
    dbSchema: "crawler",
    tables: ["sources", "tasks"],
    env: [],
    switches: [],
    routes: { panel: "/admin/crawler" },
    mount: [{ kind: "page", path: "app/admin/crawler/page.tsx", export: "CrawlerPage" }],
    privacy: { exports: false, deletes: false },
  },
  messages: crawlerMessages,
  options: crawlerOptionsSchema,
  migrations: { dir: resolveMigrationsDir(import.meta.url, "../migrations/") },
});

export {
  CRAWL_TASK_STATUSES,
  pageBlocked,
  pageUnavailable,
  type CrawledPage,
  type CrawlerErrorCode,
  type CrawlTask,
  type CrawlTaskStatus,
  type PageBlocked,
  type PageUnavailable,
  type ParseResult,
} from "./contract.js";
export type { CrawlFetcher, CrawlFetchOutcome, CrawlFetchRequest } from "./fetcher.js";
export { crawlerMessages, type CrawlerMessages } from "./messages/index.js";
export { crawlerOptionsSchema, DEFAULT_USER_AGENT, type CrawlerOptions, type CrawlerOptionsInput, type CrawlerPanelGuard } from "./options.js";
export {
  BROWSER_RESOURCE_TYPES,
  crawlerJobQueues,
  DEFAULT_BLOCK_HTML_MARKERS,
  DEFAULT_BLOCK_STATUSES,
  DEFAULT_BLOCK_TEXT_MARKERS,
  DEFAULT_BLOCK_URL_MARKERS,
  DEFAULT_UNAVAILABLE_STATUSES,
  defineCrawlSources,
  getSourceOfQueue,
  type BrowserResourceType,
  type CrawlParser,
  type CrawlSource,
  type CrawlSourceInput,
  type CrawlSources,
} from "./sources.js";
