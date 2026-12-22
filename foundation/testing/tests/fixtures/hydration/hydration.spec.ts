// Runs under `playwright test` (see playwright.config.ts), not Vitest: a click right after a navigation lands on the
// page React built, in the test's own page and in pages of contexts the test opens itself.
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { Page } from "@playwright/test";
import { expect, openPageAsNewClient, test } from "../../../src/playwright/index.js";

// React "throws the server's HTML away" 300 ms after `load` and builds the body again; only the rebuilt button counts.
const LATE_PAGE = `<!doctype html><script>self.__next_f = [];</script>
<button id="go">Go</button><p id="state">idle</p>
<script>
addEventListener("load", () => setTimeout(() => {
  document.body.innerHTML = '<button id="go">Go</button><p id="state">idle</p>';
  document.getElementById("go").addEventListener("click", () => (document.getElementById("state").textContent = "clicked"));
  document.body.append(document.createElement("next-route-announcer"));
}, 300));
</script>`;

let server: Server;
let url: string;

test.beforeAll(async () => {
  server = createServer((_request, response) => {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(LATE_PAGE);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  url = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}/`;
});

test.afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

async function clickRightAfterGoto(page: Page): Promise<string | null> {
  await page.goto(url);
  await page.locator("#go").click();
  return page.locator("#state").textContent();
}

test("the test's page", async ({ page }) => {
  expect(await clickRightAfterGoto(page)).toBe("clicked");
  await page.reload();
  await page.locator("#go").click();
  await expect(page.locator("#state")).toHaveText("clicked");
});

test("a page of browser.newContext()", async ({ browser }) => {
  const context = await browser.newContext();
  expect(await clickRightAfterGoto(await context.newPage())).toBe("clicked");
  await context.close();
});

test("a page of browser.newPage()", async ({ browser }) => {
  const page = await browser.newPage();
  expect(await clickRightAfterGoto(page)).toBe("clicked");
  await page.close();
});

test("a page of openPageAsNewClient", async ({ browser }) => {
  const page = await openPageAsNewClient(browser);
  expect(await clickRightAfterGoto(page)).toBe("clicked");
  await page.context().close();
});

test.describe("with settleHydration off", () => {
  test.use({ settleHydration: false });

  test("the click is lost, in the test's page and in an opened context", async ({ page, browser }) => {
    expect(await clickRightAfterGoto(page)).toBe("idle");
    const context = await browser.newContext();
    expect(await clickRightAfterGoto(await context.newPage())).toBe("idle");
    await context.close();
  });
});

test("shadows browser.newContext only while a test runs", ({ browser }) => {
  expect(Object.hasOwn(browser, "newContext")).toBe(true);
});

test.afterAll(({ browser }) => {
  // Outside every test the worker's browser has its own method again.
  expect(Object.hasOwn(browser, "newContext")).toBe(false);
});
