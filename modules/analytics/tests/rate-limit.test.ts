// The funnel endpoint's rate limit: a token bucket per step, held in memory, keyed by no visitor data.
// A request over the limit gets the same answer as a counted one and counts nothing.
import { analytics } from "@softure-ai/analytics";
import { getAnalyticsOptions, handleFunnelBeacon, handleFunnelPixel } from "@softure-ai/analytics/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { APP_ORIGIN, createConfig, createTestFunnel, FUNNEL_STEPS, listCounts, type TestFunnel } from "./support.js";

const ENDPOINT = `${APP_ORIGIN}/api/analytics/funnel`;
const HEADERS = { referer: `${APP_ORIGIN}/pricing`, "sec-fetch-site": "same-origin" };

let funnel: TestFunnel | undefined;

afterEach(async () => {
  await funnel?.database.close();
  funnel = undefined;
  vi.restoreAllMocks();
});

async function setUp(rateLimit: { perMinute: number } | false): Promise<TestFunnel> {
  funnel = await createTestFunnel({ funnel: { steps: [...FUNNEL_STEPS], rateLimit } });
  return funnel;
}

function beacon(step: string): Request {
  return new Request(ENDPOINT, { method: "POST", body: `step=${step}`, headers: { "content-type": "text/plain;charset=UTF-8", ...HEADERS } });
}

function pixel(step: string): Request {
  return new Request(`${ENDPOINT}?step=${step}`, { headers: HEADERS });
}

async function countOf(test: TestFunnel, step: string): Promise<number> {
  return (await listCounts(test)).filter((row) => row.step === step).reduce((sum, row) => sum + row.count, 0);
}

describe("the funnel endpoint's rate limit", () => {
  it("counts at most perMinute requests of one step and answers 204 to every one", async () => {
    const test = await setUp({ perMinute: 3 });
    const statuses: number[] = [];
    for (let index = 0; index < 5; index += 1) statuses.push((await handleFunnelBeacon(test.ctx, beacon("pricing"))).status);
    expect(statuses).toEqual([204, 204, 204, 204, 204]);
    expect(await countOf(test, "pricing")).toBe(3);
  });

  it("keeps a separate allowance for each step", async () => {
    const test = await setUp({ perMinute: 2 });
    for (let index = 0; index < 3; index += 1) await handleFunnelBeacon(test.ctx, beacon("pricing"));
    for (let index = 0; index < 3; index += 1) await handleFunnelBeacon(test.ctx, beacon("checkout"));
    expect(await countOf(test, "pricing")).toBe(2);
    expect(await countOf(test, "checkout")).toBe(2);
  });

  it("answers the pixel over the limit and counts nothing", async () => {
    const test = await setUp({ perMinute: 1 });
    const first = await handleFunnelPixel(test.ctx, pixel("landing"));
    const second = await handleFunnelPixel(test.ctx, pixel("landing"));
    expect([first.status, second.status]).toEqual([200, 200]);
    expect(second.headers.get("content-type")).toBe("image/gif");
    expect(await countOf(test, "landing")).toBe(1);
  });

  it("refills the allowance over the minute", async () => {
    const test = await setUp({ perMinute: 3 });
    for (let index = 0; index < 4; index += 1) await handleFunnelBeacon(test.ctx, beacon("pricing"));
    expect(await countOf(test, "pricing")).toBe(3);
    test.clock.advance(19_000);
    await handleFunnelBeacon(test.ctx, beacon("pricing"));
    expect(await countOf(test, "pricing")).toBe(3);
    test.clock.advance(1_000);
    await handleFunnelBeacon(test.ctx, beacon("pricing"));
    await handleFunnelBeacon(test.ctx, beacon("pricing"));
    expect(await countOf(test, "pricing")).toBe(4);
  });

  it("does not spend the allowance on requests it ignores", async () => {
    const test = await setUp({ perMinute: 1 });
    await handleFunnelBeacon(test.ctx, beacon("nope"));
    await handleFunnelBeacon(test.ctx, beacon("signup"));
    await handleFunnelBeacon(test.ctx, beacon("pricing"));
    expect(await countOf(test, "pricing")).toBe(1);
  });

  it("counts every request with rateLimit: false", async () => {
    const test = await setUp(false);
    for (let index = 0; index < 5; index += 1) await handleFunnelBeacon(test.ctx, beacon("pricing"));
    expect(await countOf(test, "pricing")).toBe(5);
  });

  it("limits each config on its own", async () => {
    const first = await createTestFunnel({ funnel: { steps: [...FUNNEL_STEPS], rateLimit: { perMinute: 1 } } });
    funnel = await createTestFunnel({ funnel: { steps: [...FUNNEL_STEPS], rateLimit: { perMinute: 1 } } });
    try {
      await handleFunnelBeacon(first.ctx, beacon("pricing"));
      await handleFunnelBeacon(funnel.ctx, beacon("pricing"));
      expect(await countOf(first, "pricing")).toBe(1);
      expect(await countOf(funnel, "pricing")).toBe(1);
    } finally {
      await first.database.close();
    }
  });
});

describe("the funnel endpoint's drop log", () => {
  it("warns once, naming the step, when a step starts dropping requests", async () => {
    const test = await setUp({ perMinute: 1 });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await handleFunnelBeacon(test.ctx, beacon("pricing"));
    expect(warn).not.toHaveBeenCalled();
    await handleFunnelBeacon(test.ctx, beacon("pricing"));
    await handleFunnelBeacon(test.ctx, beacon("pricing"));
    expect(warn.mock.calls).toEqual([
      ['@softure-ai/analytics: the funnel step "pricing" is over its rate limit (1 a minute); its requests are not counted until it refills'],
    ]);
  });

  it("warns for each step on its own and again a minute later", async () => {
    const test = await setUp({ perMinute: 1 });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    for (let index = 0; index < 2; index += 1) await handleFunnelBeacon(test.ctx, beacon("pricing"));
    for (let index = 0; index < 2; index += 1) await handleFunnelBeacon(test.ctx, beacon("checkout"));
    expect(warn).toHaveBeenCalledTimes(2);
    expect(String(warn.mock.calls[1]?.[0])).toContain('"checkout"');
    test.clock.advance(30_000);
    for (let index = 0; index < 2; index += 1) await handleFunnelBeacon(test.ctx, beacon("pricing"));
    expect(warn).toHaveBeenCalledTimes(2);
    test.clock.advance(60_000);
    for (let index = 0; index < 2; index += 1) await handleFunnelBeacon(test.ctx, beacon("pricing"));
    expect(warn).toHaveBeenCalledTimes(3);
  });
});

describe("funnel.rateLimit", () => {
  it("defaults to 600 a minute", () => {
    expect(getAnalyticsOptions(createConfig()).funnel.rateLimit).toEqual({ perMinute: 600 });
  });

  it("takes false or a whole perMinute from 1 to 1 000 000", () => {
    expect(getAnalyticsOptions(createConfig({ funnel: { rateLimit: false } })).funnel.rateLimit).toBe(false);
    expect(getAnalyticsOptions(createConfig({ funnel: { rateLimit: { perMinute: 1_000_000 } } })).funnel.rateLimit).toEqual({ perMinute: 1_000_000 });
    for (const perMinute of [0, 1.5, 1_000_001, Number.NaN]) {
      expect(() => analytics({ funnel: { rateLimit: { perMinute } } })).toThrow("options.funnel.rateLimit");
    }
    // @ts-expect-error: true is not a limit
    expect(() => analytics({ funnel: { rateLimit: true } })).toThrow("options.funnel.rateLimit");
    // @ts-expect-error: a bucket takes only perMinute
    expect(() => analytics({ funnel: { rateLimit: { perMinute: 5, burst: 2 } } })).toThrow("options.funnel.rateLimit");
  });
});
