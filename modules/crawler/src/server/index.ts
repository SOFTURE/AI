// Server-only API of @softure-ai/crawler. Every function receives `{ db, clock, config }` (the same object works for
// jobs and files) and never reads request scope; `next/*` imports are not allowed here.
export { classifyPage, type PageVerdict } from "./classify.js";
export type { CrawlerContext } from "./context.js";
export { createCrawlerJobHandlers, type CrawlerFetchers, type CreateCrawlerJobHandlersOptions } from "./handler.js";
export { createHttpFetcher, createRobotsChecker, type CrawlerHttpSeam, type RobotsChecker, type RobotsCheckerOptions, type RobotsVerdict } from "./http-fetcher.js";
export { getCrawlerOptions, getCrawlerPanelRoute } from "./options.js";
export { getCrawlerOverview, type CrawlerOverview, type CrawlSourceOverview, type CrawlSourceState } from "./overview.js";
export { getVisibleText } from "./page-text.js";
export { reparseSource, type ReparseReport, type ReparseSourceInput } from "./reparse.js";
export { getProductToken, isPathAllowed, parseRobots, type RobotsRules } from "./robots.js";
export { listRecentSnapshots, readSnapshot, SNAPSHOT_KIND, storeSnapshot, type StoredSnapshot } from "./snapshots.js";
export { ensureSourceRows } from "./source-state.js";
export { enqueueCrawl, getCrawlTask, listCrawlTasks, type EnqueueCrawlInput, type EnqueueCrawlResult, type EnqueuedCrawl, type ListCrawlTasksInput } from "./tasks.js";
