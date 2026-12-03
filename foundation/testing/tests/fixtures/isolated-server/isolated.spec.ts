// Runs under `playwright test` (see playwright.config.ts), not Vitest: every test checks it talks to its worker's server.
import { expect, test } from "../../../src/playwright/index.js";

for (const name of ["first", "second", "third", "fourth"]) {
  test(`${name} test reaches its worker's own server`, async ({ page, request, baseURL, appServer }, testInfo) => {
    const port = Number(process.env.PORT_BASE) + testInfo.parallelIndex;
    expect(appServer?.port).toBe(port);
    expect(baseURL).toBe(`http://127.0.0.1:${String(port)}`);
    expect(appServer?.env.WORKER_MARKER).toBe(`worker-${String(testInfo.parallelIndex)}`);
    await page.goto("/");
    const answer = JSON.parse((await page.locator("#answer").textContent()) ?? "{}") as { port: string; marker: string };
    expect(answer).toEqual({ port: String(port), marker: `worker-${String(testInfo.parallelIndex)}`, extra: null });
    const viaRequest = await request.get("/");
    expect(viaRequest.ok()).toBe(true);
    // Keep both workers busy, so the four tests spread over both slots.
    await page.waitForTimeout(300);
    testInfo.annotations.push({ type: "port", description: String(port) });
  });
}
