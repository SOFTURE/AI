// The page timings route: who may report, what a report may hold, the app's limit, and the histogram it records by
// route pattern, device and timing.
import { metrics, type Attributes } from "@opentelemetry/api";
import {
  AggregationTemporality,
  InMemoryMetricExporter,
  MeterProvider,
  PeriodicExportingMetricReader,
  type HistogramMetricData,
} from "@opentelemetry/sdk-metrics";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createPageTimingsRoute, PAGE_TIMING_METRIC_NAME, type PageTimingsRouteOptions } from "../src/next/index.js";

const ROUTES = ["/reels", "/reels/[reelId]"];

type Point = { readonly attributes: Attributes; readonly count: number; readonly sum: number };

let exporter: InMemoryMetricExporter;
let reader: PeriodicExportingMetricReader;
let meterProvider: MeterProvider;

beforeEach(() => {
  exporter = new InMemoryMetricExporter(AggregationTemporality.CUMULATIVE);
  reader = new PeriodicExportingMetricReader({ exporter, exportIntervalMillis: 3_600_000 });
  meterProvider = new MeterProvider({ readers: [reader] });
});

afterEach(async () => {
  await meterProvider.shutdown();
  metrics.disable();
});

async function collect(): Promise<{ points: Point[]; boundaries: number[]; unit: string }> {
  await reader.forceFlush();
  const points: Point[] = [];
  let boundaries: number[] = [];
  let unit = "";
  for (const batch of exporter.getMetrics()) {
    for (const scope of batch.scopeMetrics) {
      for (const metric of scope.metrics as HistogramMetricData[]) {
        expect(metric.descriptor.name).toBe(PAGE_TIMING_METRIC_NAME);
        unit = metric.descriptor.unit;
        for (const point of metric.dataPoints) {
          boundaries = point.value.buckets.boundaries;
          points.push({ attributes: point.attributes, count: point.value.count, sum: point.value.sum ?? 0 });
        }
      }
    }
  }
  return { points, boundaries, unit };
}

function createRoute(options: Partial<PageTimingsRouteOptions> = {}) {
  return createPageTimingsRoute({ routes: ROUTES, isAllowed: () => Promise.resolve(true), meter: meterProvider.getMeter("test"), ...options });
}

function post(body: string, headers: Record<string, string> = {}): Request {
  return new Request("https://app.example/page-timings", { method: "POST", body, headers: { "content-type": "application/json", ...headers } });
}

const ENTRY = { route: "/reels/[reelId]", device: "phone", timing: "screen", seconds: 0.8 } as const;

describe("createPageTimingsRoute", () => {
  it("records every entry by route, device and timing and answers 204, never cached", async () => {
    const { POST } = createRoute();
    const response = await POST(
      post(JSON.stringify({ entries: [ENTRY, { ...ENTRY, seconds: 1.2 }, { route: "/reels", device: "desk", timing: "ttfb", seconds: 0.1 }] })),
    );
    expect(response.status).toBe(204);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const { points, boundaries, unit } = await collect();
    expect(unit).toBe("s");
    expect(boundaries).toEqual([0.05, 0.1, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 5, 6, 8, 10, 15, 20, 30, 60]);
    expect(points).toEqual([
      { attributes: { route: "/reels/[reelId]", device: "phone", timing: "screen" }, count: 2, sum: 2 },
      { attributes: { route: "/reels", device: "desk", timing: "ttfb" }, count: 1, sum: 0.1 },
    ]);
  });

  it("answers 401 and reads nothing when the request may not report", async () => {
    let isLimitAsked = false;
    const { POST } = createRoute({
      isAllowed: () => Promise.resolve(false),
      limit: () => {
        isLimitAsked = true;
        return Promise.resolve({ ok: true });
      },
    });
    expect((await POST(post(JSON.stringify({ entries: [ENTRY] })))).status).toBe(401);
    expect(isLimitAsked).toBe(false);
    expect((await collect()).points).toEqual([]);
  });

  it.each([
    ["not JSON", "{"],
    ["no entries", JSON.stringify({ entries: [] })],
    ["a route outside the list", JSON.stringify({ entries: [{ ...ENTRY, route: "/reels/1f3c" }] })],
    ["an unknown device", JSON.stringify({ entries: [{ ...ENTRY, device: "tv" }] })],
    ["an unknown timing", JSON.stringify({ entries: [{ ...ENTRY, timing: "lcp" }] })],
    ["a negative time", JSON.stringify({ entries: [{ ...ENTRY, seconds: -1 }] })],
    ["a time over 300 s", JSON.stringify({ entries: [{ ...ENTRY, seconds: 300.5 }] })],
    ["an extra field", JSON.stringify({ entries: [{ ...ENTRY, path: "/reels/1f3c" }] })],
    ["an extra top field", JSON.stringify({ entries: [ENTRY], user: "x" })],
    ["51 entries", JSON.stringify({ entries: Array.from({ length: 51 }, () => ENTRY) })],
  ])("answers 400 for %s and records nothing", async (_name, body) => {
    const { POST } = createRoute();
    expect((await POST(post(body))).status).toBe(400);
    expect((await collect()).points).toEqual([]);
  });

  it("takes 50 entries and the edges of the time range", async () => {
    const { POST } = createRoute();
    const entries = [...Array.from({ length: 48 }, () => ENTRY), { ...ENTRY, seconds: 0 }, { ...ENTRY, seconds: 300 }];
    expect((await POST(post(JSON.stringify({ entries })))).status).toBe(204);
    expect((await collect()).points[0]?.count).toBe(50);
  });

  it("answers 413 for a body over 16 KB, by its header or by its text", async () => {
    const { POST } = createRoute();
    expect((await POST(post(JSON.stringify({ entries: [ENTRY] }), { "content-length": "16385" }))).status).toBe(413);
    const padded = JSON.stringify({ entries: [ENTRY], pad: "x".repeat(16_400) });
    expect((await POST(new Request("https://app.example/page-timings", { method: "POST", body: padded }))).status).toBe(413);
    expect((await collect()).points).toEqual([]);
  });

  it("stops reading a streamed body without a length at 16 KB and answers 413", async () => {
    const { POST } = createRoute();
    let pulled = 0;
    let isCancelled = false;
    const body = new ReadableStream<Uint8Array>({
      pull: (controller) => {
        pulled += 1;
        controller.enqueue(new TextEncoder().encode("x".repeat(1_024)));
        if (pulled === 64) controller.close();
      },
      cancel: () => {
        isCancelled = true;
      },
    });
    const request = new Request("https://app.example/page-timings", { method: "POST", body, duplex: "half" } as RequestInit);

    expect((await POST(request)).status).toBe(413);
    expect(pulled).toBeLessThan(20);
    expect(isCancelled).toBe(true);
    expect((await collect()).points).toEqual([]);
  });

  it("reads a body whose length header is not a number like one without it", async () => {
    const { POST } = createRoute();
    expect((await POST(post(JSON.stringify({ entries: [ENTRY] }), { "content-length": "many" }))).status).toBe(204);
    const padded = JSON.stringify({ entries: [ENTRY], pad: "x".repeat(16_400) });
    expect((await POST(post(padded, { "content-length": "many" }))).status).toBe(413);
  });

  it("answers 429 with the wait when the app's limit refuses a valid report", async () => {
    const { POST } = createRoute({ limit: () => Promise.resolve({ ok: false, retryAfterSeconds: 42 }) });
    const response = await POST(post(JSON.stringify({ entries: [ENTRY] })));
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("42");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect((await collect()).points).toEqual([]);
  });

  it("asks the limit only for a valid report, and records when it passes", async () => {
    const asked: string[] = [];
    const { POST } = createRoute({
      limit: (request) => {
        asked.push(request.url);
        return Promise.resolve({ ok: true });
      },
    });
    await POST(post("{"));
    expect(asked).toEqual([]);
    expect((await POST(post(JSON.stringify({ entries: [ENTRY] })))).status).toBe(204);
    expect(asked).toEqual(["https://app.example/page-timings"]);
    expect((await collect()).points).toHaveLength(1);
  });

  it("records on the global meter, read at the first report, when none is given", async () => {
    const { POST } = createPageTimingsRoute({ routes: ROUTES, isAllowed: () => Promise.resolve(true) });
    metrics.setGlobalMeterProvider(meterProvider);
    expect((await POST(post(JSON.stringify({ entries: [ENTRY] })))).status).toBe(204);
    expect((await POST(post(JSON.stringify({ entries: [ENTRY] })))).status).toBe(204);
    expect((await collect()).points[0]?.count).toBe(2);
  });

  it("accepts a report without any meter provider and records nowhere", async () => {
    const { POST } = createPageTimingsRoute({ routes: ROUTES, isAllowed: () => Promise.resolve(true) });
    expect((await POST(post(JSON.stringify({ entries: [ENTRY] })))).status).toBe(204);
    expect((await collect()).points).toEqual([]);
  });

  it("refuses to start without a route pattern", () => {
    expect(() => createPageTimingsRoute({ routes: [], isAllowed: () => Promise.resolve(true) })).toThrow(
      "createPageTimingsRoute needs at least one route pattern",
    );
  });
});
