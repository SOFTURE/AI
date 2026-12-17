// @vitest-environment happy-dom
import { ok } from "@softure-ai/core";
import { crawlerMessages, defineCrawlSources } from "@softure-ai/crawler";
import { toCrawlerPanelData } from "@softure-ai/crawler/next";
import { enqueueCrawl, getCrawlerOverview } from "@softure-ai/crawler/server";
import { CrawlerPanel } from "@softure-ai/crawler/ui";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createTestCrawler, type TestCrawler } from "./support.js";

const en = crawlerMessages.en;
let crawler: TestCrawler | undefined;

afterEach(async () => {
  cleanup();
  await crawler?.close();
  crawler = undefined;
});

describe("the crawler panel", () => {
  it("shows a blocked source as paused with its reason, and the newest snapshots", async () => {
    crawler = await createTestCrawler(() =>
      defineCrawlSources({
        maps: { fetcher: "browser", robots: false, pacing: { minGapMs: 1 }, parse: (page) => (page.html.includes("h1") ? ok({}) : { ok: false, error: "app.no_title" }) },
        site: { parse: () => ok({}) },
      }),
    );
    const test = crawler;
    test.browser.setPage("https://maps.example/a", { html: "<p>unusual traffic</p>" });
    test.browser.setPage("https://maps.example/b", { html: "<p>no title</p>" });
    await enqueueCrawl(test.ctx, test.sources, { source: "maps", url: "https://maps.example/b" });
    await test.run();
    test.clock.advance(1000);
    await enqueueCrawl(test.ctx, test.sources, { source: "maps", url: "https://maps.example/a" });
    await test.run();

    const data = toCrawlerPanelData(await getCrawlerOverview(test.ctx, test.sources), en, test.config);
    render(<CrawlerPanel {...data} messages={en} />);

    const maps = screen.getByRole("heading", { name: "maps" }).closest("li");
    if (maps === null) throw new Error("maps row missing");
    expect(maps.getAttribute("data-state")).toBe("paused");
    expect(within(maps).getByText("Paused")).toBeTruthy();
    expect(within(maps).getByText("Paused until Dec 16, 2026, 1:15 PM: crawler.blocked")).toBeTruthy();
    expect(within(maps).getByText("Queue: 1 waiting, 0 at work")).toBeTruthy();
    expect(within(maps).getByText("Tasks: 1 pending · 1 done · 0 unavailable · 0 failed")).toBeTruthy();
    expect(within(maps).getByText("Last block on Dec 16, 2026, 1:00 PM: text:unusual traffic (1 in a row)")).toBeTruthy();
    expect(within(maps).getByText("Last page on Dec 16, 2026, 1:00 PM")).toBeTruthy();

    const site = screen.getByRole("heading", { name: "site" }).closest("li");
    expect(site?.getAttribute("data-state")).toBe("idle");
    expect(within(site as HTMLElement).getByText(en.sources.noPageYet)).toBeTruthy();

    const snapshot = screen.getByRole("heading", { name: "maps · https://maps.example/b" }).closest("li");
    expect(within(snapshot as HTMLElement).getByText("Done")).toBeTruthy();
    expect(within(snapshot as HTMLElement).getByText("Parse error: app.no_title")).toBeTruthy();
  });

  it("says when there is no source and no snapshot", () => {
    render(<CrawlerPanel sources={[]} snapshots={[]} messages={en} />);

    expect(screen.getByText(en.sources.empty)).toBeTruthy();
    expect(screen.getByText(en.snapshots.empty)).toBeTruthy();
  });
});
