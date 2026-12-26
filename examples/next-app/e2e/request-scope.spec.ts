import { expect, test } from "@playwright/test";

/** The visit numbers the page's readers saw in their render's store (app/request-scope/page.tsx). */
async function readVisits(page: import("@playwright/test").Page): Promise<string[]> {
  await page.goto("/request-scope");
  return page.locator("[data-reader-visit]").evaluateAll((readers) => readers.map((reader) => reader.getAttribute("data-reader-visit") ?? ""));
}

// The production build keeps @softure-ai/db external (withDatabaseBuild, host "vps"): issue #2083.
test("two readers of one render share the app's request scope, and the next render gets a new store", async ({ page }) => {
  expect(await readVisits(page)).toEqual(["1", "2"]);
  expect(await readVisits(page)).toEqual(["1", "2"]);
});
