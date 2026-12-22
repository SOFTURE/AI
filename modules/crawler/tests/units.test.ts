import { ok } from "@softure-ai/core";
import { crawlerJobQueues, crawlerMessages, defineCrawlSources, getSourceOfQueue, type CrawledPage } from "@softure-ai/crawler";
import { classifyPage, createRobotsChecker, enqueueCrawl, getCrawlTask, getProductToken, getVisibleText, isPathAllowed, listCrawlTasks, parseRobots } from "@softure-ai/crawler/server";
import { loopbackHttpSeam, startFixtureServer, type FixtureServer } from "@softure-ai/crawler/testing";
import { afterEach, describe, expect, it } from "vitest";
import { createTestCrawler, NOW, type TestCrawler } from "./support.js";

const parse = () => ok(null);

describe("defineCrawlSources", () => {
  it("fills in the defaults and names the queue after the source", () => {
    const sources = defineCrawlSources({ listings: { parse } });

    expect(sources.listings).toMatchObject({
      name: "listings",
      queue: "crawl.listings",
      fetcher: "http",
      pacing: { minGapMs: 10_000, jitterMs: 5000 },
      maxPerHour: null,
      concurrency: 1,
      maxAttempts: 3,
      transientRetries: 5,
      transientDelaySeconds: 60,
      timeoutMs: 45_000,
      block: { urls: [], text: [], html: [], statuses: [], replaceDefaults: false, pauseSeconds: 900, maxPauseSeconds: 21_600 },
      unavailable: { statuses: [], urls: [], text: [] },
      browser: { blockResources: ["image", "media", "font"], scroll: { steps: 0, delayMs: 700 } },
    });
  });

  it("refuses a bad name, a bad option, a pause cap under the pause and an empty map", () => {
    expect(() => defineCrawlSources({ "Bad.Name": { parse } })).toThrow(/source name "Bad.Name"/);
    expect(() => defineCrawlSources({ a: { parse, concurrency: 0 } })).toThrow(/source "a" is invalid: concurrency/);
    expect(() => defineCrawlSources({ a: { parse, block: { pauseSeconds: 600, maxPauseSeconds: 60 } } })).toThrow(/maxPauseSeconds/);
    expect(() => defineCrawlSources({ a: { parse: "nope" as never } })).toThrow(/parse/);
    expect(() => defineCrawlSources({})).toThrow(/at least one source/);
  });

  it("gives jobs one paced queue per source whose attempts cover the task's failures and transient retries", () => {
    const sources = defineCrawlSources({
      maps: { fetcher: "browser", pacing: { minGapMs: 20_000, jitterMs: 10_000 }, concurrency: 2, maxAttempts: 2, transientRetries: 4, timeoutMs: 90_000, parse },
      site: { parse },
    });

    expect(crawlerJobQueues(sources)).toEqual({
      "crawl.maps": {
        concurrency: 2,
        maxAttempts: 7,
        backoff: { baseSeconds: 30, maxSeconds: 3600 },
        leaseSeconds: 180,
        rateLimit: { minGapMs: 20_000, jitterMs: 10_000 },
        shutdown: "release",
      },
      "crawl.site": {
        concurrency: 1,
        maxAttempts: 9,
        backoff: { baseSeconds: 30, maxSeconds: 3600 },
        leaseSeconds: 90,
        rateLimit: { minGapMs: 10_000, jitterMs: 5000 },
        shutdown: "release",
      },
    });
    expect(getSourceOfQueue(sources, "crawl.maps")?.name).toBe("maps");
    expect(getSourceOfQueue(sources, "crawl.other")).toBeNull();
    expect(getSourceOfQueue(sources, "mail.send")).toBeNull();
  });
});

describe("classifyPage", () => {
  const sources = defineCrawlSources({
    a: { parse, block: { text: ["sign in to continue"], statuses: [403] }, unavailable: { urls: ["/login"], text: ["account is private"], statuses: [451] } },
    bare: { parse, block: { replaceDefaults: true, text: ["go away"] } },
  });
  const page = (fields: Partial<CrawledPage>): CrawledPage => ({ url: "https://x.example/p", finalUrl: "https://x.example/p", status: 200, html: "<p>ok</p>", fetchedAt: NOW, isSnapshot: false, ...fields });
  const a = sources.a;
  const bare = sources.bare;
  if (a === undefined || bare === undefined) throw new Error("sources missing");

  it("tells a block from a gone page, a server failure, an HTTP error and a page", () => {
    expect(classifyPage(page({ status: 429 }), a)).toEqual({ kind: "blocked", reason: "status:429" });
    expect(classifyPage(page({ status: 403 }), a)).toEqual({ kind: "blocked", reason: "status:403" });
    expect(classifyPage(page({ finalUrl: "https://x.example/sorry/index?continue=1" }), a)).toEqual({ kind: "blocked", reason: "url:/sorry/" });
    expect(classifyPage(page({ html: "<script>window._cf_chl_opt={}</script>" }), a)).toEqual({ kind: "blocked", reason: "html:cf_chl_opt" });
    expect(classifyPage(page({ html: "<p>Please <b>Sign in</b> to continue</p>" }), a)).toEqual({ kind: "blocked", reason: "text:sign in to continue" });
    expect(classifyPage(page({ status: 503, html: "<p>Verify you are human</p>" }), a)).toEqual({ kind: "blocked", reason: "text:verify you are human" });
    expect(classifyPage(page({ status: 404 }), a)).toEqual({ kind: "unavailable", reason: "status:404" });
    expect(classifyPage(page({ status: 451 }), a)).toEqual({ kind: "unavailable", reason: "status:451" });
    expect(classifyPage(page({ finalUrl: "https://x.example/login?next=/p" }), a)).toEqual({ kind: "unavailable", reason: "url:/login" });
    expect(classifyPage(page({ html: "<h2>This Account is Private</h2>" }), a)).toEqual({ kind: "unavailable", reason: "text:account is private" });
    expect(classifyPage(page({ status: 502 }), a)).toEqual({ kind: "transient", reason: "status:502" });
    expect(classifyPage(page({ status: 400 }), a)).toEqual({ kind: "http_error", reason: "status:400" });
    expect(classifyPage(page({ status: 304 }), a)).toEqual({ kind: "http_error", reason: "status:304" });
    expect(classifyPage(page({}), a)).toEqual({ kind: "page" });
  });

  it("drops the default markers when a source replaces them", () => {
    expect(classifyPage(page({ status: 429 }), bare)).toEqual({ kind: "http_error", reason: "status:429" });
    expect(classifyPage(page({ html: "<p>unusual traffic</p>" }), bare)).toEqual({ kind: "page" });
    expect(classifyPage(page({ html: "<p>Go away</p>" }), bare)).toEqual({ kind: "blocked", reason: "text:go away" });
  });

  it("reads markers in the visible text only", () => {
    expect(getVisibleText("<style>.captcha{}</style><!-- unusual traffic --><p>Caf&eacute; &amp; bar&nbsp;&#65;&#99999999;</p>")).toBe("caf&eacute; & bar a");
    expect(classifyPage(page({ html: '<div data-x="unusual traffic"></div><p>fine</p>' }), a)).toEqual({ kind: "page" });
    expect(getVisibleText("<SCRIPT type=x>captcha</Script ><scripts>kept</scripts><svg><text>icon</text></svg><!-- open")).toBe("kept");
  });

  it("reads a hostile page in linear time", () => {
    const started = performance.now();
    getVisibleText("<!--".repeat(50_000));
    getVisibleText("<script".repeat(50_000));
    expect(performance.now() - started).toBeLessThan(1000);
  });
});

const toLoopback = {
  ...loopbackHttpSeam,
  resolveHost: (_hostname: string, _family: number, callback: (error: Error | null, addresses: { address: string; family: number }[]) => void) =>
    callback(null, [{ address: "127.0.0.1", family: 4 }]),
};
const BOT = "softure-ai-crawler";

describe("the robots.txt cache", () => {
  let server: FixtureServer | undefined;
  afterEach(async () => {
    await server?.close();
    server = undefined;
  });

  async function startChecker(options: { readonly maxEntries?: number; readonly maxCacheBytes?: number; readonly now?: () => number } = {}) {
    server = await startFixtureServer();
    const checker = createRobotsChecker({ http: { allowedPorts: [server.port], timeoutMs: 5000, maxBytes: 1024 * 1024 }, cacheSeconds: 3600, now: () => NOW.getTime(), ...options }, toLoopback);
    return { server, checker, urlOf: (host: string) => `http://${host}:${String(server?.port)}/page` };
  }

  function countRobotsReads(fixture: FixtureServer): number {
    return fixture.requests.filter((path) => path === "/robots.txt").length;
  }

  it("drops the oldest origin once it holds maxEntries, so that origin's robots.txt is read again", async () => {
    const { server: fixture, checker, urlOf } = await startChecker({ maxEntries: 2 });

    for (const host of ["a.test", "b.test", "c.test", "a.test"]) {
      expect(await checker.isAllowed(urlOf(host), BOT)).toBe(true);
    }

    expect(countRobotsReads(fixture)).toBe(4);
  });

  it("drops the oldest origin once the stored rules pass maxCacheBytes", async () => {
    const { server: fixture, checker, urlOf } = await startChecker({ maxCacheBytes: 12_000 });
    const rules = Array.from({ length: 100 }, (_, index) => `Disallow: /private-${String(index)}`).join("\n");
    fixture.setRoute("/robots.txt", { body: `User-agent: *\n${rules}\n`, contentType: "text/plain" });

    for (const host of ["a.test", "b.test", "a.test"]) {
      expect(await checker.isAllowed(urlOf(host), BOT)).toBe(true);
    }

    expect(countRobotsReads(fixture)).toBe(3);
  });

  it("reads robots.txt once for checks of one origin that start together", async () => {
    const { server: fixture, checker, urlOf } = await startChecker();
    fixture.setRoute("/robots.txt", { body: "User-agent: *\nDisallow: /private\n", contentType: "text/plain", delayMs: 50 });

    const verdicts = await Promise.all([checker.check(urlOf("a.test"), BOT), checker.check(urlOf("a.test"), BOT), checker.check(urlOf("a.test"), BOT)]);

    expect(verdicts).toEqual(["allowed", "allowed", "allowed"]);
    expect(countRobotsReads(fixture)).toBe(1);
  });

  it("calls a robots.txt that answers 503 unreachable, never allowed, and reads it again on the next check", async () => {
    const { server: fixture, checker, urlOf } = await startChecker();
    fixture.setRoute("/robots.txt", { status: 503, body: "try later" });

    expect(await checker.check(urlOf("a.test"), BOT)).toBe("unreachable");
    expect(await checker.isAllowed(urlOf("a.test"), BOT)).toBe(false);
    expect(countRobotsReads(fixture)).toBe(2);

    fixture.setRoute("/robots.txt", { body: "User-agent: *\nDisallow: /private\n", contentType: "text/plain" });

    expect(await checker.check(urlOf("a.test"), BOT)).toBe("allowed");
    expect(await checker.check(`http://a.test:${String(fixture.port)}/private/x`, BOT)).toBe("disallowed");
    expect(countRobotsReads(fixture)).toBe(3);
  });
});

describe("robots.txt", () => {
  const robots = [
    "User-agent: otherbot",
    "Disallow: /",
    "",
    "User-agent: *",
    "Disallow: /private",
    "Allow: /private/open",
    "Disallow: /*.pdf$",
    "Disallow:",
    "",
    "User-agent: acme-bot",
    "User-agent: second",
    "Disallow: /acme-only",
  ].join("\n");

  it("takes the group of the crawler's token, else the wildcard group, longest match first, Allow on a tie", () => {
    const wildcard = parseRobots(robots, "softure-ai-crawler");
    expect(isPathAllowed(wildcard, "/")).toBe(true);
    expect(isPathAllowed(wildcard, "/private/page")).toBe(false);
    expect(isPathAllowed(wildcard, "/private/open/page")).toBe(true);
    expect(isPathAllowed(wildcard, "/files/a.pdf")).toBe(false);
    expect(isPathAllowed(wildcard, "/files/a.pdf?x=1")).toBe(true);
    expect(isPathAllowed(wildcard, "/acme-only")).toBe(true);

    const named = parseRobots(robots, "acme-bot");
    expect(isPathAllowed(named, "/private/page")).toBe(true);
    expect(isPathAllowed(named, "/acme-only/x")).toBe(false);
    expect(isPathAllowed(parseRobots(robots, "otherbot"), "/anything")).toBe(false);
    expect(isPathAllowed(parseRobots("User-agent: *\nAllow: /a\nDisallow: /a", "x"), "/a")).toBe(true);
    expect(isPathAllowed(parseRobots("", "x"), "/a")).toBe(true);
    expect(isPathAllowed(parseRobots("User-agent: *\nDisallow: /a*b*c$ # comment", "x"), "/a-x-b-y-c")).toBe(false);
    expect(isPathAllowed(parseRobots("User-agent: *\nDisallow: /a*b*c$", "x"), "/a-x-b-y-cd")).toBe(true);
  });

  it("reads a robots.txt with more than 5000 rules for the crawler as disallow all", () => {
    const robots = `User-agent: *\n${Array.from({ length: 6000 }, (_, index) => `Allow: /p${String(index)}`).join("\n")}\n`;
    const parsed = parseRobots(robots, "x");

    expect(parsed.rules).toHaveLength(1);
    expect(isPathAllowed(parsed, "/p1")).toBe(false);
  });

  it("reads a hostile robots.txt in linear time", () => {
    const started = performance.now();
    const robots = parseRobots(`User-agent: *\n${"#".repeat(100_000)}\nDisallow: /${"*a".repeat(200)}$`, "x");
    expect(isPathAllowed(robots, `/${"a".repeat(2000)}b`)).toBe(true);
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it("names the crawler by the token of its user agent", () => {
    expect(getProductToken("Mozilla/5.0 (compatible; acme-bot; +https://acme.example/bot)")).toBe("acme-bot");
    expect(getProductToken("Mozilla/5.0 (compatible; softure-ai-crawler)")).toBe("softure-ai-crawler");
    expect(getProductToken("AcmeBot/1.2")).toBe("acmebot");
  });
});

describe("enqueueCrawl", () => {
  let crawler: TestCrawler | undefined;
  afterEach(async () => {
    await crawler?.close();
    crawler = undefined;
  });

  async function setUp(): Promise<TestCrawler> {
    crawler = await createTestCrawler(() => defineCrawlSources({ maps: { fetcher: "browser", robots: false, pacing: { minGapMs: 1 }, parse: () => ok({ n: 1 }) } }));
    return crawler;
  }

  it("keeps one task per URL and joins its live job", async () => {
    const test = await setUp();
    const first = await enqueueCrawl(test.ctx, test.sources, { source: "maps", url: "https://maps.example/a", meta: { campaign: "c1" } });
    const second = await enqueueCrawl(test.ctx, test.sources, { source: "maps", url: "https://maps.example/a", meta: { campaign: "c2" } });

    if (!first.ok || !second.ok) throw new Error("enqueue failed");
    expect(first.value.isExisting).toBe(false);
    expect(second.value).toMatchObject({ isExisting: true, jobId: first.value.jobId, task: { id: first.value.task.id, meta: { campaign: "c1" }, status: "pending" } });
  });

  it("returns a done task as it is, and fetches it again on refresh", async () => {
    const test = await setUp();
    test.browser.setPage("https://maps.example/a", { html: "<p>a</p>" });
    await enqueueCrawl(test.ctx, test.sources, { source: "maps", url: "https://maps.example/a" });
    await test.run();

    const again = await enqueueCrawl(test.ctx, test.sources, { source: "maps", url: "https://maps.example/a" });
    if (!again.ok) throw new Error("enqueue failed");
    expect(again.value).toMatchObject({ isExisting: true, jobId: null, task: { status: "done" } });

    const refreshed = await enqueueCrawl(test.ctx, test.sources, { source: "maps", url: "https://maps.example/a", refresh: true });
    if (!refreshed.ok) throw new Error("enqueue failed");
    expect(refreshed.value.jobId).not.toBeNull();
    expect(refreshed.value.task.status).toBe("pending");
    test.clock.advance(1000);
    await test.run();
    expect(test.browser.requests).toEqual(["https://maps.example/a", "https://maps.example/a"]);
    expect(await getCrawlTask(test.ctx, refreshed.value.task.id)).toMatchObject({ status: "done", result: { n: 1 } });
  });

  it("enqueues inside the caller's transaction, so a rollback leaves no task", async () => {
    const test = await setUp();
    await expect(
      test.ctx.db.transaction(async (tx) => {
        await enqueueCrawl({ ...test.ctx, db: tx }, test.sources, { source: "maps", url: "https://maps.example/a" });
        throw new Error("rolled back");
      }),
    ).rejects.toThrow("rolled back");
    expect(await listCrawlTasks(test.ctx)).toEqual([]);
  });

  it("refuses an unknown source, a URL that is not http(s), credentials in a URL and meta that is not JSON", async () => {
    const test = await setUp();
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;

    expect(await enqueueCrawl(test.ctx, test.sources, { source: "nope", url: "https://a.example/" })).toEqual({ ok: false, error: "crawler.unknown_source" });
    expect(await enqueueCrawl(test.ctx, test.sources, { source: "maps", url: "ftp://a.example/" })).toEqual({ ok: false, error: "crawler.invalid_url" });
    expect(await enqueueCrawl(test.ctx, test.sources, { source: "maps", url: "not a url" })).toEqual({ ok: false, error: "crawler.invalid_url" });
    expect(await enqueueCrawl(test.ctx, test.sources, { source: "maps", url: "https://user:pw@a.example/" })).toEqual({ ok: false, error: "crawler.invalid_url" });
    expect(await enqueueCrawl(test.ctx, test.sources, { source: "maps", url: `https://a.example/${"x".repeat(4100)}` })).toEqual({ ok: false, error: "crawler.invalid_url" });
    expect(await enqueueCrawl(test.ctx, test.sources, { source: "maps", url: "https://a.example/", meta: cyclic })).toEqual({ ok: false, error: "crawler.invalid_meta" });
    expect(await getCrawlTask(test.ctx, "not-an-id")).toBeNull();
  });
});

describe("crawler messages", () => {
  it("ships English as its only built-in dictionary", () => {
    expect(Object.keys(crawlerMessages)).toEqual(["en"]);
    expect(crawlerMessages.en.page.title).toBe("Crawler");
  });
});
