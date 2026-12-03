import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { chromium, type Browser, type BrowserContext } from "@playwright/test";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { trackServerActions } from "@softure-ai/testing/playwright";
import { CHROMIUM_PATH, hasChromium } from "./chromium.js";

// A page whose buttons start server-action-shaped requests (a POST with a `Next-Action` header, as Next.js sends
// them) on a slow endpoint. The server records which actions ran to the end.

const ACTION_DELAY_MS = 600;

const ACTION_PAGE = `<main>
  <button id="action" onclick="setTimeout(() => fetch('/action', { method: 'POST', headers: { 'Next-Action': 'abc123' }, body: 'x' }), 0)">Save</button>
  <button id="plain" onclick="fetch('/plain', { method: 'POST', body: 'x' })">Plain</button>
  <button id="stuck" onclick="fetch('/stuck', { method: 'POST', headers: { 'Next-Action': 'def456' }, body: 'x' })">Stuck</button>
</main>`;

let server: Server;
let baseURL: string;
let browser: Browser;
let completed: string[] = [];
let context: BrowserContext | undefined;

beforeAll(async () => {
  server = createServer((request, response) => {
    const path = new URL(request.url ?? "/", "http://localhost").pathname;
    if (request.method === "POST") {
      request.resume();
      const delay = path === "/stuck" ? 60_000 : ACTION_DELAY_MS;
      const timer = setTimeout(() => {
        response.writeHead(200, { "content-type": "text/plain" }).end("done");
        completed.push(path);
      }, delay);
      request.socket.on("close", () => clearTimeout(timer));
      return;
    }
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(path === "/next" ? "<h1>Next</h1>" : ACTION_PAGE);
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
  completed = [];
});

async function openContext(): Promise<BrowserContext> {
  context = await browser.newContext({ baseURL });
  return context;
}

describe.skipIf(!hasChromium)("trackServerActions", () => {
  it("lets a server action started by a click finish before page.goto leaves the page", async () => {
    const opened = await openContext();
    trackServerActions(opened);
    const page = await opened.newPage();
    await page.goto("/");
    await page.getByRole("button", { name: "Save" }).click();
    await page.goto("/next");
    expect(completed).toEqual(["/action"]);
    await expect(page.locator("h1").textContent()).resolves.toBe("Next");
  });

  it("settles before reload, goBack and goForward too, on a page opened before tracking started", async () => {
    const opened = await openContext();
    const page = await opened.newPage();
    trackServerActions(opened);
    await page.goto("/");
    await page.goto("/next");
    await page.goBack();
    await page.getByRole("button", { name: "Save" }).click();
    await page.goForward();
    expect(completed).toEqual(["/action"]);
    await page.goBack();
    await page.getByRole("button", { name: "Save" }).click();
    await page.reload();
    expect(completed).toEqual(["/action", "/action"]);
  });

  it("does not wait for a POST that is not a server action", async () => {
    const opened = await openContext();
    const tracker = trackServerActions(opened);
    const page = await opened.newPage();
    await page.goto("/");
    await page.getByRole("button", { name: "Plain" }).click();
    expect(tracker.pending()).toBe(0);
    await page.goto("/next");
    expect(completed).toEqual([]);
  });

  it("fails the navigation naming the action that did not answer within the timeout", async () => {
    const opened = await openContext();
    trackServerActions(opened, { timeout: 300 });
    const page = await opened.newPage();
    await page.goto("/");
    await page.getByRole("button", { name: "Stuck" }).click();
    await expect(page.goto("/next")).rejects.toThrow(/page\.goto waited 300 ms for 1 server action: POST .*\/stuck/);
  });

  it("stops waiting once disposed", async () => {
    const opened = await openContext();
    const tracker = trackServerActions(opened);
    const page = await opened.newPage();
    await page.goto("/");
    tracker.dispose();
    await page.getByRole("button", { name: "Save" }).click();
    await page.goto("/next");
    expect(completed).toEqual([]);
  });
});

describe.skipIf(!hasChromium)("trackServerActions with a dialog open", () => {
  it("still navigates when an alert keeps the page from answering", { timeout: 15_000 }, async () => {
    const opened = await openContext();
    trackServerActions(opened);
    const page = await opened.newPage();
    await page.goto("/");
    const shown = new Promise<void>((resolve) => page.once("dialog", () => resolve()));
    void page.evaluate(() => setTimeout(() => alert("Saved"), 0));
    await shown;
    await page.goto("/next");
    await expect(page.locator("h1").textContent()).resolves.toBe("Next");
  });
});
