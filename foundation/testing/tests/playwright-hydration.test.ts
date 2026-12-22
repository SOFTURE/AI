import { spawn } from "node:child_process";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { chromium, type Browser, type BrowserContext } from "@playwright/test";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { trackHydration, trackServerActions, waitForInteractive } from "@softure-ai/testing/playwright";
import { CHROMIUM_PATH, hasChromium } from "./chromium.js";

// Fake Next.js pages: `__next_f` marks the App Router. On `/late` React "throws the server's HTML away" 300 ms after
// `load` and builds the body again, so the server's button ignores clicks and only the rebuilt one counts them; the
// route announcer comes with the rebuild, as Next adds it after the first commit.

const REBUILD_DELAY_MS = 300;

const REBUILT_BODY = `<button id="go">Go</button><p id="state">idle</p>`;

const LATE_PAGE = `<!doctype html><script>self.__next_f = [];</script>
<button id="go">Go</button><p id="state">idle</p>
<script>
addEventListener("load", () => setTimeout(() => {
  document.body.innerHTML = ${JSON.stringify(REBUILT_BODY)};
  document.getElementById("go").addEventListener("click", () => (document.getElementById("state").textContent = "clicked"));
  document.body.append(document.createElement("next-route-announcer"));
}, ${String(REBUILD_DELAY_MS)}));
</script>`;

const PLAIN_PAGE = `<!doctype html><h1>Plain</h1>`;
const STUCK_PAGE = `<!doctype html><script>self.__next_f = [];</script><h1>Stuck</h1>`;

let server: Server;
let baseURL: string;
let browser: Browser;
let context: BrowserContext | undefined;

beforeAll(async () => {
  server = createServer((request, response) => {
    const path = new URL(request.url ?? "/", "http://localhost").pathname;
    const body = path === "/plain" ? PLAIN_PAGE : path === "/stuck" ? STUCK_PAGE : LATE_PAGE;
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(body);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseURL = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  if (hasChromium) browser = await chromium.launch({ executablePath: CHROMIUM_PATH });
});

afterAll(async () => {
  await browser?.close();
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

afterEach(async () => {
  await context?.close();
  context = undefined;
});

async function openContext(): Promise<BrowserContext> {
  context = await browser.newContext({ baseURL });
  return context;
}

describe.skipIf(!hasChromium)("trackHydration", () => {
  it("makes a click right after page.goto land on the page React built", async () => {
    const opened = await openContext();
    trackHydration(opened);
    const page = await opened.newPage();
    await page.goto("/late");
    await page.locator("#go").click();
    await expect(page.locator("#state").textContent()).resolves.toBe("clicked");
  });

  it("waits after reload, goBack and goForward too, on a page opened before tracking started", async () => {
    const opened = await openContext();
    const page = await opened.newPage();
    trackHydration(opened);
    await page.goto("/late");
    await page.reload();
    await page.locator("#go").click();
    await expect(page.locator("#state").textContent()).resolves.toBe("clicked");
    await page.goto("/plain");
    await page.goBack();
    await page.locator("#go").click();
    await expect(page.locator("#state").textContent()).resolves.toBe("clicked");
    await page.goForward();
    await expect(page.locator("h1").textContent()).resolves.toBe("Plain");
  });

  it("loses the click without it, which is the race it closes", async () => {
    const page = await (await openContext()).newPage();
    await page.goto("/late");
    await page.locator("#go").click();
    await page.locator("next-route-announcer").waitFor({ state: "attached" });
    await expect(page.locator("#state").textContent()).resolves.toBe("idle");
  });

  it("skips the wait for waitUntil commit", async () => {
    const opened = await openContext();
    trackHydration(opened);
    const page = await opened.newPage();
    await page.goto("/late", { waitUntil: "commit" });
    await expect(page.locator("next-route-announcer").count()).resolves.toBe(0);
  });

  it("fails a navigation to a Next page that never commits, naming the page", async () => {
    const opened = await openContext();
    trackHydration(opened, { timeout: 500 });
    const page = await opened.newPage();
    await expect(page.goto("/stuck")).rejects.toThrow(`page.goto: the Next.js page ${baseURL}/stuck did not become interactive within 500 ms`);
  });

  it("gives the pages their own navigations back on dispose, whatever order the trackers stop in", async () => {
    const opened = await openContext();
    const page = await opened.newPage();
    const actions = trackServerActions(opened);
    const hydration = trackHydration(opened);
    expect(Object.hasOwn(page, "goto")).toBe(true);
    actions.dispose();
    expect(Object.hasOwn(page, "goto")).toBe(true);
    hydration.dispose();
    expect(Object.hasOwn(page, "goto")).toBe(false);
    expect(Object.hasOwn(page, "reload")).toBe(false);
  });
});

describe.skipIf(!hasChromium)("waitForInteractive", () => {
  it("resolves at once on a page that is not a Next.js page", async () => {
    const page = await (await openContext()).newPage();
    await page.goto("/plain");
    const started = Date.now();
    await waitForInteractive(page, { timeout: 5_000 });
    expect(Date.now() - started).toBeLessThan(1_000);
  });

  it("resolves once the route announcer is in the document", async () => {
    const page = await (await openContext()).newPage();
    await page.goto("/late");
    await waitForInteractive(page);
    await expect(page.locator("next-route-announcer").count()).resolves.toBe(1);
  });

  it("resolves at once on a blank page", async () => {
    const page = await (await openContext()).newPage();
    await expect(waitForInteractive(page, { timeout: 100 })).resolves.toBeUndefined();
  });
});

interface JsonReport {
  stats: { expected: number; unexpected: number };
  errors: unknown[];
}

describe.skipIf(!hasChromium)("the settleHydration option of test", () => {
  it("lands a click right after goto in the test's page and in contexts the test opens", { timeout: 60_000 }, async () => {
    const cli = join(import.meta.dirname, "../../../node_modules/@playwright/test/cli.js");
    const run = spawn(process.execPath, [cli, "test", "-c", join(import.meta.dirname, "fixtures/hydration/playwright.config.ts")]);
    let stdout = "";
    let stderr = "";
    run.stdout.on("data", (chunk: Buffer) => (stdout += chunk.toString("utf8")));
    run.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString("utf8")));
    const code = await new Promise<number | null>((resolve) => run.on("close", resolve));
    const report = JSON.parse(stdout) as JsonReport;
    expect(report.stats, stderr).toMatchObject({ expected: 6, unexpected: 0 });
    expect(report.errors).toEqual([]);
    expect(code).toBe(0);
  });
});
