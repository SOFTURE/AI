import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ok } from "@softure-ai/core";
import { defineCrawlSources } from "@softure-ai/crawler";
import { createPlaywrightFetcher, scrollLikePerson } from "@softure-ai/crawler/browser";
import { startFixtureServer, type FixtureServer } from "@softure-ai/crawler/testing";
import { chromium } from "playwright";
import { afterEach, describe, expect, it } from "vitest";

/**
 * The Chromium the browser test drives: `PLAYWRIGHT_CHROMIUM_PATH` (CI sets it to the runner's Chrome) or Playwright's
 * own build. Without either the test skips; a configured path that does not exist fails it.
 */
const CHROMIUM_PATH = process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined;
const hasChromium = CHROMIUM_PATH !== undefined || existsSync(chromium.executablePath());

const PAGE = `<!doctype html><html><body>
<img src="/photo.png" alt="">
<ul id="list"></ul>
<script>
  document.getElementById("list").innerHTML = "<li>Hair clinic</li><li>Barber</li>";
</script>
</body></html>`;

describe("scrollLikePerson", () => {
  it("turns the wheel the asked number of times with pauses around the delay", async () => {
    const wheel: number[] = [];
    const waits: number[] = [];
    const page = {
      mouse: {
        wheel: (_x: number, y: number) => {
          wheel.push(y);
          return Promise.resolve();
        },
      },
      waitForTimeout: (ms: number) => {
        waits.push(ms);
        return Promise.resolve();
      },
    };

    await scrollLikePerson(page, { steps: 3, delayMs: 1000, random: () => 0.5 });

    expect(wheel).toEqual([600, 600, 600]);
    expect(waits).toEqual([1000, 1000, 1000]);
  });
});

describe.skipIf(!hasChromium)("createPlaywrightFetcher", () => {
  let server: FixtureServer | undefined;
  let profiles: string | undefined;
  afterEach(async () => {
    await server?.close();
    if (profiles !== undefined) rmSync(profiles, { recursive: true, force: true });
  });

  it("renders a local page with its scripts, follows a redirect and skips blocked resources", async () => {
    server = await startFixtureServer({ "/start": { redirect: "/list" }, "/list": { body: PAGE }, "/photo.png": { body: "png", contentType: "image/png" } });
    profiles = mkdtempSync(join(tmpdir(), "crawler-profiles-"));
    const sources = defineCrawlSources({ maps: { fetcher: "browser", browser: { blockResources: ["image"], scroll: { steps: 2, delayMs: 10 } }, parse: () => ok(null) } });
    const source = sources.maps;
    if (source === undefined) throw new Error("source missing");
    const fetcher = createPlaywrightFetcher({ profilesDir: profiles, ...(CHROMIUM_PATH === undefined ? {} : { executablePath: CHROMIUM_PATH }) });

    try {
      const outcome = await fetcher.fetch({ url: `${server.origin}/start`, source, userAgent: "test-crawler", timeoutMs: 20_000, signal: new AbortController().signal });

      expect(outcome.kind).toBe("page");
      if (outcome.kind !== "page") return;
      expect(outcome.status).toBe(200);
      expect(outcome.finalUrl).toBe(`${server.origin}/list`);
      expect(outcome.html).toContain("<li>Hair clinic</li><li>Barber</li>");
      expect(server.requests).toEqual(["/start", "/list"]);
      expect(existsSync(join(profiles, "maps"))).toBe(true);
    } finally {
      await fetcher.close();
    }
  }, 60_000);
});
