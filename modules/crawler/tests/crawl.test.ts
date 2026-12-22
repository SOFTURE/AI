import { err, ok } from "@softure-ai/core";
import { crawlerJobQueues, defineCrawlSources, pageUnavailable, type CrawledPage, type CrawlSources } from "@softure-ai/crawler";
import { enqueueCrawl, getCrawlerOverview, getCrawlTask, readSnapshot, reparseSource } from "@softure-ai/crawler/server";
import { getQueuePause } from "@softure-ai/jobs/server";
import { afterEach, describe, expect, it } from "vitest";
import { createTestCrawler, DAY_SECONDS, HOUR_MS, NOW, SECOND_MS, type TestCrawler } from "./support.js";

const LISTING = "<html><body><h1>Hair clinic</h1><p>Open daily</p></body></html>";

function readTitle(page: CrawledPage) {
  const match = /<h1>([^<]*)<\/h1>/.exec(page.html);
  return match === null ? err("app.no_title") : ok({ title: match[1] });
}

/** `maps` goes through the fake browser, `site` over HTTP to the fixture server. */
function makeSources(): CrawlSources {
  return defineCrawlSources({
    maps: { fetcher: "browser", pacing: { minGapMs: 1, jitterMs: 0 }, robots: false, transientRetries: 2, maxAttempts: 2, parse: readTitle },
    site: { fetcher: "http", pacing: { minGapMs: 1, jitterMs: 0 }, parse: readTitle },
  });
}

let crawler: TestCrawler | undefined;

afterEach(async () => {
  await crawler?.close();
  crawler = undefined;
});

async function setUp(sources: (origin: string) => CrawlSources = makeSources): Promise<TestCrawler> {
  crawler = await createTestCrawler(sources);
  return crawler;
}

async function enqueue(test: TestCrawler, source: string, url: string) {
  const enqueued = await enqueueCrawl(test.ctx, test.sources, { source, url });
  if (!enqueued.ok) throw new Error(`enqueue failed: ${enqueued.error}`);
  return enqueued.value.task.id;
}

async function getTask(test: TestCrawler, id: string) {
  const task = await getCrawlTask(test.ctx, id);
  if (task === null) throw new Error("task missing");
  return task;
}

describe("a crawl of a page", () => {
  it("stores the page, parses it and links the snapshot from the task", async () => {
    const test = await setUp();
    test.server.setRoute("/clinic", { body: LISTING });
    const id = await enqueue(test, "site", `${test.server.origin}/clinic`);

    const report = await test.run();

    expect(report).toEqual({ succeeded: 1, retried: 0, failed: 0, stale: 0 });
    const task = await getTask(test, id);
    expect(task).toMatchObject({ status: "done", httpStatus: 200, result: { title: "Hair clinic" }, parseError: null, lastError: null, failures: 0 });
    expect(task.fetchedAt).toEqual(NOW);
    expect(task.snapshotFileId).not.toBeNull();
    expect(await readSnapshot(test.ctx, { source: "site", fileId: task.snapshotFileId ?? "" })).toBe(LISTING);
    expect(test.server.requests).toEqual(["/robots.txt", "/clinic"]);
  });

  it("keeps a parser's error on a stored page instead of fetching again", async () => {
    const test = await setUp();
    test.server.setRoute("/empty", { body: "<p>no title</p>" });
    const id = await enqueue(test, "site", `${test.server.origin}/empty`);

    await test.run();

    expect(await getTask(test, id)).toMatchObject({ status: "done", result: null, parseError: "app.no_title" });
  });
});

describe("a block", () => {
  it("pauses only the source that showed it, while the other source goes on", async () => {
    const test = await setUp();
    test.browser.setPage("https://maps.example/a", { html: "<p>Our systems have detected unusual traffic from your network.</p>" });
    test.browser.setPage("https://maps.example/b", { html: LISTING });
    test.server.setRoute("/clinic", { body: LISTING });
    const blocked = await enqueue(test, "maps", "https://maps.example/a");
    const waiting = await enqueue(test, "maps", "https://maps.example/b");
    const other = await enqueue(test, "site", `${test.server.origin}/clinic`);

    await test.run();

    expect(await getQueuePause(test.ctx, "crawl.maps")).toEqual({ source: "handler", reason: "crawler.blocked", until: new Date(NOW.getTime() + 900 * SECOND_MS) });
    expect(await getQueuePause(test.ctx, "crawl.site")).toBeNull();
    expect(await getTask(test, blocked)).toMatchObject({ status: "pending", lastError: "crawler.blocked", failures: 0, transientFailures: 0, snapshotFileId: null });
    expect(await getTask(test, waiting)).toMatchObject({ status: "pending", fetchedAt: null });
    expect(await getTask(test, other)).toMatchObject({ status: "done" });
    expect(test.browser.requests).toEqual(["https://maps.example/a"]);

    const overview = await getCrawlerOverview(test.ctx, test.sources);
    expect(overview.sources.find((source) => source.name === "maps")).toMatchObject({
      state: "paused",
      pauseReason: "crawler.blocked",
      lastBlockReason: "text:unusual traffic",
      consecutiveBlocks: 1,
      queueDepth: { pending: 2, running: 0 },
      tasks: { pending: 2, done: 0, unavailable: 0, failed: 0 },
    });
    expect(overview.sources.find((source) => source.name === "site")).toMatchObject({ state: "idle", consecutiveBlocks: 0, tasks: { done: 1 } });
  });

  it("doubles the pause for a block in a row and resets after a page", async () => {
    const test = await setUp();
    test.browser.setPage("https://maps.example/a", { html: "<p>captcha</p>", finalUrl: "https://maps.example/sorry/index" });
    const id = await enqueue(test, "maps", "https://maps.example/a");

    await test.run();
    test.clock.advance(901 * SECOND_MS);
    await test.run();

    const second = await getQueuePause(test.ctx, "crawl.maps");
    expect(second?.until).toEqual(new Date(test.clock.now().getTime() + 1800 * SECOND_MS));

    test.browser.setPage("https://maps.example/a", { html: LISTING });
    test.clock.advance(1801 * SECOND_MS);
    await test.run();

    expect(await getTask(test, id)).toMatchObject({ status: "done", result: { title: "Hair clinic" }, failures: 0 });
    const overview = await getCrawlerOverview(test.ctx, test.sources);
    expect(overview.sources.find((source) => source.name === "maps")).toMatchObject({ consecutiveBlocks: 0, lastBlockReason: "url:/sorry/", state: "idle" });
  });

  it("does not see a block in a script that only loads a captcha widget", async () => {
    const test = await setUp();
    test.browser.setPage("https://maps.example/a", { html: `<script src="https://www.google.com/recaptcha/api.js"></script>${LISTING}` });
    const id = await enqueue(test, "maps", "https://maps.example/a");

    await test.run();

    expect(await getTask(test, id)).toMatchObject({ status: "done" });
    expect(await getQueuePause(test.ctx, "crawl.maps")).toBeNull();
  });

  it("pauses the source when the parser recognizes a block the markers missed", async () => {
    const test = await setUp(() =>
      defineCrawlSources({
        maps: { fetcher: "browser", robots: false, pacing: { minGapMs: 1 }, parse: (page) => (page.html.includes("login") ? { ok: false, outcome: "blocked", error: "app.login_wall" } : ok(null)) },
      }),
    );
    test.browser.setPage("https://maps.example/a", { html: "<form>login</form>" });
    const id = await enqueue(test, "maps", "https://maps.example/a");

    await test.run();

    expect(await getQueuePause(test.ctx, "crawl.maps")).toMatchObject({ reason: "crawler.blocked" });
    expect(await getTask(test, id)).toMatchObject({ status: "pending", snapshotFileId: null });
  });
});

describe("a gone page and a transient failure", () => {
  it("ends a 404 as unavailable without a retry", async () => {
    const test = await setUp();
    const id = await enqueue(test, "site", `${test.server.origin}/gone`);

    const report = await test.run();

    expect(report.succeeded).toBe(1);
    expect(await getTask(test, id)).toMatchObject({ status: "unavailable", lastError: "crawler.unavailable", httpStatus: 404, failures: 0, snapshotFileId: null });
  });

  it("ends a page the parser calls private as unavailable, with its snapshot", async () => {
    const test = await setUp(() =>
      defineCrawlSources({
        maps: { fetcher: "browser", robots: false, pacing: { minGapMs: 1 }, parse: (page) => (page.html.includes("private") ? pageUnavailable("app.private") : ok(null)) },
      }),
    );
    test.browser.setPage("https://maps.example/p", { html: "<p>This account is private</p>" });
    const id = await enqueue(test, "maps", "https://maps.example/p");

    await test.run();

    const task = await getTask(test, id);
    expect(task).toMatchObject({ status: "unavailable", lastError: "app.private" });
    expect(task.snapshotFileId).not.toBeNull();
  });

  it("tries a 503 again later without counting a failure, then counts once the transient retries are used", async () => {
    const test = await setUp();
    test.browser.setPage("https://maps.example/a", { status: 503, html: "<p>try later</p>" });
    const id = await enqueue(test, "maps", "https://maps.example/a");

    const first = await test.run();

    expect(first).toEqual({ succeeded: 0, retried: 1, failed: 0, stale: 0 });
    expect(await getTask(test, id)).toMatchObject({ status: "pending", failures: 0, transientFailures: 1, lastError: "crawler.transient" });
    expect(await getQueuePause(test.ctx, "crawl.maps")).toBeNull();

    test.clock.advance(60 * SECOND_MS);
    await test.run();
    test.clock.advance(60 * SECOND_MS);
    await test.run();

    expect(await getTask(test, id)).toMatchObject({ status: "pending", failures: 1, transientFailures: 2 });
  });

  it("fails the task once its counted failures are used", async () => {
    const test = await setUp();
    test.browser.setPage("https://maps.example/a", { status: 400, html: "<p>bad</p>" });
    const id = await enqueue(test, "maps", "https://maps.example/a");

    await test.run();
    expect(await getTask(test, id)).toMatchObject({ status: "pending", failures: 1, lastError: "crawler.http_error", httpStatus: 400 });

    test.clock.advance(HOUR_MS);
    const second = await test.run();

    expect(second.failed).toBe(1);
    expect(await getTask(test, id)).toMatchObject({ status: "failed", failures: 2 });
  });

  it("ends a fetch that hangs at the source's hard limit as a transient failure", async () => {
    const test = await setUp(() =>
      defineCrawlSources({ maps: { fetcher: "browser", robots: false, pacing: { minGapMs: 1 }, timeoutMs: 1000, parse: readTitle } }),
    );
    test.browser.setPage("https://maps.example/slow", { fail: "hang" });
    const id = await enqueue(test, "maps", "https://maps.example/slow");

    await test.run();

    expect(await getTask(test, id)).toMatchObject({ status: "pending", transientFailures: 1, lastError: "crawler.timeout" });
  });

  it("counts a URL the guarded fetcher refuses as a failure", async () => {
    const test = await setUp();
    const id = await enqueue(test, "site", "http://127.0.0.1:1/private");

    await test.run();

    expect(await getTask(test, id)).toMatchObject({ failures: 1, lastError: "crawler.invalid_url" });
  });
});

describe("robots.txt and the hourly cap", () => {
  it("skips a URL robots.txt disallows for the crawler", async () => {
    const test = await setUp();
    test.server.setRoute("/robots.txt", { body: "User-agent: *\nDisallow: /private\n", contentType: "text/plain" });
    test.server.setRoute("/private/page", { body: LISTING });
    const id = await enqueue(test, "site", `${test.server.origin}/private/page`);

    await test.run();

    expect(await getTask(test, id)).toMatchObject({ status: "unavailable", lastError: "crawler.robots_disallowed", fetchedAt: null });
    expect(test.server.requests).toEqual(["/robots.txt"]);
  });

  it("tries a task again later when its robots.txt cannot be reached, without fetching the page", async () => {
    const test = await setUp();
    test.server.setRoute("/robots.txt", { status: 503, body: "try later" });
    test.server.setRoute("/clinic", { body: LISTING });
    const id = await enqueue(test, "site", `${test.server.origin}/clinic`);

    const report = await test.run();

    expect(report).toEqual({ succeeded: 0, retried: 1, failed: 0, stale: 0 });
    expect(await getTask(test, id)).toMatchObject({ status: "pending", failures: 0, transientFailures: 1, lastError: "crawler.robots_unreachable", fetchedAt: null });
    expect(test.server.requests).toEqual(["/robots.txt"]);
  });

  it("reads robots.txt again on each retry, so a short outage does not use up the task", async () => {
    const test = await setUp(() =>
      defineCrawlSources({ site: { fetcher: "http", pacing: { minGapMs: 1, jitterMs: 0 }, transientRetries: 3, transientDelaySeconds: 60, parse: readTitle } }),
    );
    test.server.setRoute("/robots.txt", { status: 503, body: "try later" });
    test.server.setRoute("/clinic", { body: LISTING });
    const id = await enqueue(test, "site", `${test.server.origin}/clinic`);

    await test.run();
    test.clock.advance(60 * SECOND_MS);
    await test.run();
    test.server.setRoute("/robots.txt", { status: 404, body: "" });
    test.clock.advance(60 * SECOND_MS);
    await test.run();

    expect(await getTask(test, id)).toMatchObject({ status: "done", result: { title: "Hair clinic" }, failures: 0 });
    expect(test.server.requests).toEqual(["/robots.txt", "/robots.txt", "/robots.txt", "/clinic"]);
  });

  it("holds a source at its hourly cap until its oldest claim leaves the hour, without a pause", async () => {
    const test = await setUp(() =>
      defineCrawlSources({ maps: { fetcher: "browser", robots: false, pacing: { minGapMs: 1 }, maxPerHour: 1, parse: readTitle } }),
    );
    test.browser.setPage("https://maps.example/a", { html: LISTING });
    test.browser.setPage("https://maps.example/b", { html: LISTING });
    await enqueue(test, "maps", "https://maps.example/a");
    test.clock.advance(SECOND_MS);
    const second = await enqueue(test, "maps", "https://maps.example/b");

    await test.run();
    test.clock.advance(10 * SECOND_MS);
    await test.run();

    expect(await getQueuePause(test.ctx, "crawl.maps")).toBeNull();
    expect(await getTask(test, second)).toMatchObject({ status: "pending", fetchedAt: null });
    expect(test.browser.requests).toEqual(["https://maps.example/a"]);

    test.clock.advance(HOUR_MS - 10 * SECOND_MS);
    await test.run();
    expect(await getTask(test, second)).toMatchObject({ status: "done" });
    expect(test.browser.requests).toEqual(["https://maps.example/a", "https://maps.example/b"]);
  });

  it("hands the pacing and the hourly cap to the source's jobs queue", () => {
    const sources = defineCrawlSources({ maps: { pacing: { minGapMs: 20_000, jitterMs: 5000 }, maxPerHour: 120, parse: readTitle } });
    expect(crawlerJobQueues(sources)["crawl.maps"]?.rateLimit).toEqual({ minGapMs: 20_000, jitterMs: 5000, max: 120, perSeconds: 3600 });
    const uncapped = defineCrawlSources({ maps: { pacing: { minGapMs: 20_000 }, parse: readTitle } });
    expect(crawlerJobQueues(uncapped)["crawl.maps"]?.rateLimit).toEqual({ minGapMs: 20_000, jitterMs: 0 });
  });
});

describe("snapshots", () => {
  it("stores the same content once per source and extends its expiry", async () => {
    const test = await setUp();
    test.browser.setPage("https://maps.example/a", { html: LISTING });
    test.browser.setPage("https://maps.example/b", { html: LISTING });
    const first = await enqueue(test, "maps", "https://maps.example/a");
    await test.run();
    test.clock.advance(DAY_SECONDS * SECOND_MS);
    const second = await enqueue(test, "maps", "https://maps.example/b");
    await test.run();

    const a = await getTask(test, first);
    const b = await getTask(test, second);
    expect(b.snapshotFileId).toBe(a.snapshotFileId);
    expect(test.storage.objects().size).toBe(1);

    // 30 days after the second fetch the shared snapshot is still live, though the first fetch is 31 days old.
    test.clock.advance(30 * DAY_SECONDS * SECOND_MS - SECOND_MS);
    expect(await readSnapshot(test.ctx, { source: "maps", fileId: a.snapshotFileId ?? "" })).toBe(LISTING);
    test.clock.advance(2 * SECOND_MS);
    expect(await readSnapshot(test.ctx, { source: "maps", fileId: a.snapshotFileId ?? "" })).toBeNull();
  });
});

describe("reparseSource", () => {
  it("runs a changed parser over stored pages without fetching them again", async () => {
    const test = await setUp();
    test.server.setRoute("/one", { body: LISTING });
    test.server.setRoute("/two", { body: "<h1>Barber</h1>" });
    const one = await enqueue(test, "site", `${test.server.origin}/one`);
    test.clock.advance(HOUR_MS);
    const two = await enqueue(test, "site", `${test.server.origin}/two`);
    await test.run();
    test.clock.advance(SECOND_MS);
    await test.run();
    const fetches = test.server.requests.length;

    const upper = defineCrawlSources({
      site: { pacing: { minGapMs: 1 }, parse: (page) => (page.html.includes("Barber") ? pageUnavailable("app.not_a_clinic") : ok({ title: readTitleText(page).toUpperCase() })) },
    });
    const report = await reparseSource(test.ctx, upper, { source: "site" });

    expect(report).toEqual({ reparsed: 1, failed: 0, unavailable: 1, expired: 0, skipped: 0 });
    expect(await getTask(test, one)).toMatchObject({ status: "done", result: { title: "HAIR CLINIC" } });
    expect(await getTask(test, two)).toMatchObject({ status: "unavailable", lastError: "app.not_a_clinic", result: null });
    expect(test.server.requests.length).toBe(fetches);
  });

  it("reparses only pages fetched since the given time and skips expired snapshots", async () => {
    const test = await setUp();
    test.browser.setPage("https://maps.example/old", { html: "<h1>Old</h1>" });
    test.browser.setPage("https://maps.example/new", { html: "<h1>New</h1>" });
    await enqueue(test, "maps", "https://maps.example/old");
    await test.run();
    test.clock.advance(20 * DAY_SECONDS * SECOND_MS);
    await enqueue(test, "maps", "https://maps.example/new");
    await test.run();
    const since = new Date(test.clock.now().getTime() - SECOND_MS);

    expect(await reparseSource(test.ctx, test.sources, { source: "maps", since })).toEqual({ reparsed: 1, failed: 0, unavailable: 0, expired: 0, skipped: 0 });

    test.clock.advance(15 * DAY_SECONDS * SECOND_MS);
    expect(await reparseSource(test.ctx, test.sources, { source: "maps" })).toEqual({ reparsed: 1, failed: 0, unavailable: 0, expired: 1, skipped: 0 });
  });

  it("clears the last error of a task whose re-parse fails", async () => {
    const test = await setUp(() =>
      defineCrawlSources({
        maps: { fetcher: "browser", robots: false, pacing: { minGapMs: 1 }, parse: () => pageUnavailable("app.private") },
      }),
    );
    test.browser.setPage("https://maps.example/p", { html: "<p>This account is private</p>" });
    const id = await enqueue(test, "maps", "https://maps.example/p");
    await test.run();
    expect(await getTask(test, id)).toMatchObject({ status: "unavailable", lastError: "app.private" });

    const throwing = defineCrawlSources({
      maps: {
        fetcher: "browser",
        robots: false,
        pacing: { minGapMs: 1 },
        parse: () => {
          throw new Error("parser bug");
        },
      },
    });
    const report = await reparseSource(test.ctx, throwing, { source: "maps" });

    expect(report).toEqual({ reparsed: 0, failed: 1, unavailable: 0, expired: 0, skipped: 0 });
    expect(await getTask(test, id)).toMatchObject({ status: "done", result: null, parseError: "crawler.parse_threw", lastError: null });
  });

  it("leaves a task whose refresh was queued while its page was re-parsed", async () => {
    const test = await setUp();
    test.server.setRoute("/clinic", { body: LISTING });
    const id = await enqueue(test, "site", `${test.server.origin}/clinic`);
    await test.run();
    let releaseParser = () => {};
    const parserReleased = new Promise<void>((resolve) => {
      releaseParser = resolve;
    });
    let markParserStarted = () => {};
    const parserStarted = new Promise<void>((resolve) => {
      markParserStarted = resolve;
    });
    const waiting = defineCrawlSources({
      site: {
        pacing: { minGapMs: 1 },
        parse: async (page) => {
          markParserStarted();
          await parserReleased;
          return ok({ title: readTitleText(page).toUpperCase() });
        },
      },
    });

    const reparse = reparseSource(test.ctx, waiting, { source: "site" });
    await parserStarted;
    const refreshed = await enqueueCrawl(test.ctx, test.sources, { source: "site", url: `${test.server.origin}/clinic`, refresh: true });
    releaseParser();
    const report = await reparse;

    expect(refreshed.ok).toBe(true);
    expect(report).toEqual({ reparsed: 0, failed: 0, unavailable: 0, expired: 0, skipped: 1 });
    expect(await getTask(test, id)).toMatchObject({ status: "pending", result: { title: "Hair clinic" } });
  });

  it("refuses a source the app did not define", async () => {
    const test = await setUp();
    await expect(reparseSource(test.ctx, test.sources, { source: "nope" })).rejects.toThrow(/unknown source "nope"/);
  });
});

function readTitleText(page: CrawledPage): string {
  return /<h1>([^<]*)<\/h1>/.exec(page.html)?.[1] ?? "";
}
