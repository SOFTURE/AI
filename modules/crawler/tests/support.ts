// Shared setup: an app configuration with jobs (the sources' queues), files on an in-memory storage and the crawler,
// a migrated PGlite database, a test clock, a local fixture server and a fake browser.
import { createTestClock, defineSoftureConfig, type SoftureConfig, type TestClock } from "@softure-ai/core";
import { crawler, crawlerJobQueues, type CrawlerOptionsInput, type CrawlSources } from "@softure-ai/crawler";
import { createCrawlerJobHandlers, type CrawlerContext } from "@softure-ai/crawler/server";
import { createFakeBrowserFetcher, loopbackHttpSeam, startFixtureServer, type FakeBrowserFetcher, type FixtureServer } from "@softure-ai/crawler/testing";
import { createTestDatabase, type TestDatabase } from "@softure-ai/db/testing";
import { files } from "@softure-ai/files";
import { createMemoryStorage, type MemoryStorage } from "@softure-ai/files/testing";
import { jobs } from "@softure-ai/jobs";
import { runDueJobs, type RunDueJobsReport } from "@softure-ai/jobs/server";

export const NOW = new Date("2026-12-16T12:00:00Z");
export const SECOND_MS = 1000;
export const HOUR_MS = 60 * 60 * SECOND_MS;
export const DAY_SECONDS = 24 * 60 * 60;

export interface TestCrawler {
  readonly ctx: CrawlerContext;
  readonly clock: TestClock;
  readonly config: SoftureConfig;
  readonly database: TestDatabase;
  readonly storage: MemoryStorage;
  readonly server: FixtureServer;
  readonly browser: FakeBrowserFetcher;
  readonly sources: CrawlSources;
  /** Runs every due job once with the crawler's handlers (exact retry delays). */
  readonly run: (sources?: CrawlSources) => Promise<RunDueJobsReport>;
  readonly close: () => Promise<void>;
}

const quietLogger = { info: () => undefined, warn: () => undefined, error: () => undefined };

/** `makeSources` gets the fixture server's origin, so a source's parser or markers can name it. */
export async function createTestCrawler(
  makeSources: (origin: string) => CrawlSources,
  options: { readonly crawler?: CrawlerOptionsInput } = {},
): Promise<TestCrawler> {
  const server = await startFixtureServer();
  const sources = makeSources(server.origin);
  const storage = createMemoryStorage();
  const config = defineSoftureConfig({
    database: { url: "pglite://" },
    locale: "en",
    timezone: "Europe/Warsaw",
    appOrigin: "https://app.example.com",
    modules: [
      jobs({ queues: crawlerJobQueues(sources) }),
      files({ storage }),
      crawler({ ...options.crawler, http: { allowedPorts: [server.port], timeoutMs: 5000, ...options.crawler?.http } }),
    ],
  });
  const database = await createTestDatabase(config.modules);
  const clock = createTestClock(NOW);
  const ctx: CrawlerContext = { db: database.db, clock, config };
  const browser = createFakeBrowserFetcher();
  // One set of handlers per sources object, kept across runs as a worker keeps them (its robots.txt cache included).
  const handlersBySources = new Map<CrawlSources, ReturnType<typeof createCrawlerJobHandlers>>();
  const getHandlers = (current: CrawlSources) => {
    const existing = handlersBySources.get(current);
    if (existing !== undefined) return existing;
    const created = createCrawlerJobHandlers({ sources: current, fetchers: { browser }, httpSeam: loopbackHttpSeam });
    handlersBySources.set(current, created);
    return created;
  };
  const run = async (current: CrawlSources = sources) =>
    runDueJobs(ctx, {
      handlers: getHandlers(current),
      random: () => 0,
      logger: quietLogger,
    });
  return {
    ctx,
    clock,
    config,
    database,
    storage,
    server,
    browser,
    sources,
    run,
    close: async () => {
      await server.close();
      await database.close();
    },
  };
}
