import { createRequire } from "node:module";

import { context, SpanKind, SpanStatusCode, trace, type Attributes, type Span } from "@opentelemetry/api";
import {
  AggregationTemporality,
  InMemoryMetricExporter,
  MeterProvider,
  PeriodicExportingMetricReader,
} from "@opentelemetry/sdk-metrics";
import { InMemorySpanExporter, SimpleSpanProcessor, TracerProvider, type ReadableSpan } from "@opentelemetry/sdk-trace";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import type * as Pg from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { startPgInstrumentation } from "../src/node/pg-queries.js";
import {
  MAX_OPEN_REQUESTS,
  REQUEST_DB_DURATION_METRIC_NAME,
  REQUEST_DB_QUERIES_METRIC_NAME,
  RequestDbTimeProcessor,
} from "../src/node/request-db-time.js";
import { startFakePostgres, type FakePostgres } from "./fake-postgres.js";

type Point = { readonly name: string; readonly count: number; readonly sum: number; readonly attributes: Attributes };

let database: FakePostgres;
let spans: InMemorySpanExporter;
let metricExporter: InMemoryMetricExporter;
let reader: PeriodicExportingMetricReader;
let meterProvider: MeterProvider;
let tracerProvider: TracerProvider;
let processor: RequestDbTimeProcessor;
let unregister: () => void;
let pg: typeof Pg;
let pool: Pg.Pool;

beforeAll(async () => {
  database = await startFakePostgres({
    rowsFor: (statement) => (statement.includes(`"trips"`) ? 3 : 0),
    errorFor: (statement) =>
      statement.includes(`"bad_ids"`) ? { code: "22P02", message: 'invalid input syntax for type uuid: "secret"' } : undefined,
  });
  context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
});

afterAll(async () => {
  await database.close();
  context.disable();
});

beforeEach(() => {
  spans = new InMemorySpanExporter();
  metricExporter = new InMemoryMetricExporter(AggregationTemporality.CUMULATIVE);
  reader = new PeriodicExportingMetricReader({ exporter: metricExporter, exportIntervalMillis: 3_600_000 });
  meterProvider = new MeterProvider({ readers: [reader] });
  processor = new RequestDbTimeProcessor(meterProvider.getMeter("test"));
  tracerProvider = new TracerProvider({ spanProcessors: [processor, new SimpleSpanProcessor({ exporter: spans })] });
  unregister = startPgInstrumentation({ tracerProvider, meterProvider });
  // Required after the hook, as an app's dependency would be.
  pg = createRequire(import.meta.url)("pg") as typeof Pg;
  pool = new pg.Pool({ connectionString: database.url });
});

afterEach(async () => {
  await pool.end();
  unregister();
  await Promise.all([tracerProvider.shutdown(), meterProvider.shutdown()]);
});

function startRequest(attributes: Attributes = { "http.method": "GET", "next.route": "/reels/[reelId]" }): Span {
  return tracerProvider.getTracer("next.js").startSpan("GET /reels/[reelId]", { kind: SpanKind.SERVER, attributes });
}

async function inRequest(request: Span, work: () => Promise<unknown>): Promise<void> {
  await context.with(trace.setSpan(context.active(), request), work);
}

function querySpans(): ReadableSpan[] {
  return spans.getFinishedSpans().filter((span) => span.kind === SpanKind.CLIENT);
}

async function collect(): Promise<Point[]> {
  await reader.forceFlush();
  const points: Point[] = [];
  for (const batch of metricExporter.getMetrics().slice(-1)) {
    for (const scope of batch.scopeMetrics) {
      for (const metric of scope.metrics) {
        if (!metric.descriptor.name.startsWith("http.server.request.db")) continue;
        for (const point of metric.dataPoints) {
          const value = point.value as { count: number; sum: number };
          points.push({ name: metric.descriptor.name, count: value.count, sum: value.sum, attributes: point.attributes });
        }
      }
    }
  }
  return points;
}

describe("pg query spans", () => {
  it("makes one span per query under the request, named by operation and table, with no literal or value", async () => {
    const request = startRequest();

    await inRequest(request, async () => {
      await pool.query(`select "title" from "reels" where "id" = $1 and "secret" = 'hunter2'`, ["value-42"]);
      await Promise.all([pool.query("select 1"), pool.query(`update "clips" set "score" = 3 where "id" = $1`, [7])]);
    });
    request.end();

    const queries = querySpans();
    expect(queries.map((span) => span.name).sort()).toEqual(["SELECT", "SELECT reels", "UPDATE clips"]);
    for (const span of queries) {
      expect(span.parentSpanContext?.spanId).toBe(request.spanContext().spanId);
      const attributes = JSON.stringify(span.attributes);
      expect(attributes).not.toContain("hunter2");
      expect(attributes).not.toContain("value-42");
      expect(attributes).not.toMatch(/"score\\" = 3/);
    }
    const reels = queries.find((span) => span.name === "SELECT reels");
    expect(reels?.attributes).toMatchObject({
      "db.system.name": "postgresql",
      "db.query.text": `select "title" from "reels" where "id" = $1 and "secret" = ?`,
      "db.query.summary": "SELECT reels",
      "db.collection.name": "reels",
    });
    expect(database.statements).toContain(`select "title" from "reels" where "id" = $1 and "secret" = 'hunter2'`);
  });

  it("records how many rows each query returned, never their values", async () => {
    const request = startRequest();

    await inRequest(request, async () => {
      await pool.query(`select "n" from "trips"`);
      await pool.query(`select "n" from "trips" where "owner" = $1`, ["owner-7"]);
      await pool.query(`select "n" from "reels"`);
      await pool.query(`update "clips" set "score" = $1`, [3]);
    });
    request.end();

    const rows = querySpans().map((span) => [span.attributes["db.query.text"], span.attributes["db.response.returned_rows"]]);
    expect(rows).toEqual([
      [`select "n" from "trips"`, 3],
      [`select "n" from "trips" where "owner" = $1`, 3],
      [`select "n" from "reels"`, 0],
      [`update "clips" set "score" = $1`, 0],
    ]);
    expect(JSON.stringify(querySpans().map((span) => span.attributes))).not.toContain("owner-7");
  });

  it("keeps only the SQLSTATE in the status of a failed query, never the server's message", async () => {
    const request = startRequest();

    await inRequest(request, async () => {
      await expect(pool.query(`select "n" from "bad_ids" where "id" = $1`, ["secret"])).rejects.toThrow("secret");
      await expect(pool.query(`select "n" from "bad_ids"`)).rejects.toThrow("secret");
    });
    request.end();

    const failed = querySpans();
    expect(failed.map((span) => span.status)).toEqual([
      { code: SpanStatusCode.ERROR, message: "PostgreSQL error (code: 22P02)" },
      { code: SpanStatusCode.ERROR, message: "PostgreSQL error (code: 22P02)" },
    ]);
    for (const span of failed) {
      expect(JSON.stringify([span.status, span.attributes, span.events])).not.toContain("secret");
    }
  });

  it("keeps a query in its caller's trace when it waits for a client another request releases", async () => {
    const busyPool = new pg.Pool({ connectionString: database.url, max: 1 });
    const first = startRequest();
    const second = startRequest();

    try {
      await Promise.all([
        inRequest(first, () => busyPool.query(`select "id" from "reels"`)),
        inRequest(second, () => busyPool.query(`select "id" from "clips"`)),
      ]);
    } finally {
      await busyPool.end();
    }
    first.end();
    second.end();

    const parents = Object.fromEntries(querySpans().map((span) => [span.name, span.parentSpanContext?.spanId]));
    expect(parents).toEqual({ "SELECT reels": first.spanContext().spanId, "SELECT clips": second.spanContext().spanId });
    expect(spans.getFinishedSpans().map((span) => span.name)).not.toContain("pg-pool.connect");
  });

  it("makes no span for a query outside any span, and no connect span", async () => {
    await pool.query("select 1 from reels");

    expect(spans.getFinishedSpans()).toEqual([]);
  });
});

describe("RequestDbTimeProcessor", () => {
  it("records the summed query time and the query count of a request by method and route", async () => {
    const request = startRequest();
    await inRequest(request, async () => {
      await pool.query("select 1 from reels");
      await pool.query("select 1 from clips");
    });
    request.end();

    const points = await collect();
    const attributes = { "http.request.method": "GET", "http.route": "/reels/[reelId]" };
    const summed = querySpans().reduce((total, span) => total + span.duration[0] + span.duration[1] / 1e9, 0);
    expect(points).toEqual([
      { name: REQUEST_DB_DURATION_METRIC_NAME, count: 1, sum: expect.closeTo(summed, 6) as number, attributes },
      { name: REQUEST_DB_QUERIES_METRIC_NAME, count: 1, sum: 2, attributes },
    ]);
    expect(processor.openRequestCount).toBe(0);
  });

  it("records zero for a request without queries, with the stable attributes and no route when it has none", async () => {
    startRequest({ "http.request.method": "POST" }).end();
    startRequest({}).end();

    const points = await collect();
    expect(points).toEqual([
      { name: REQUEST_DB_DURATION_METRIC_NAME, count: 1, sum: 0, attributes: { "http.request.method": "POST" } },
      { name: REQUEST_DB_DURATION_METRIC_NAME, count: 1, sum: 0, attributes: { "http.request.method": "_OTHER" } },
      { name: REQUEST_DB_QUERIES_METRIC_NAME, count: 1, sum: 0, attributes: { "http.request.method": "POST" } },
      { name: REQUEST_DB_QUERIES_METRIC_NAME, count: 1, sum: 0, attributes: { "http.request.method": "_OTHER" } },
    ]);
  });

  it("measures a request continued from a remote parent, but not a nested server span", async () => {
    const remote = trace.setSpanContext(context.active(), {
      traceId: "0af7651916cd43dd8448eb211c80319c",
      spanId: "b7ad6b7169203331",
      traceFlags: 1,
      isRemote: true,
    });
    const request = tracerProvider
      .getTracer("next.js")
      .startSpan("GET", { kind: SpanKind.SERVER, attributes: { "http.method": "GET", "next.route": "/clips" } }, remote);
    await inRequest(request, async () => {
      const nested = tracerProvider.getTracer("next.js").startSpan("inner", { kind: SpanKind.SERVER });
      await pool.query("select 1 from clips");
      nested.end();
    });
    request.end();

    const points = await collect();
    expect(points.filter((point) => point.name === REQUEST_DB_QUERIES_METRIC_NAME)).toEqual([
      { name: REQUEST_DB_QUERIES_METRIC_NAME, count: 1, sum: 1, attributes: { "http.request.method": "GET", "http.route": "/clips" } },
    ]);
  });

  it("ignores client spans that are not PostgreSQL queries and query spans ending after their request", async () => {
    const request = startRequest();
    const tracer = tracerProvider.getTracer("test");
    let late: Span | undefined;
    await inRequest(request, () => {
      tracer.startSpan("GET api", { kind: SpanKind.CLIENT, attributes: { "http.method": "GET" } }).end();
      late = tracer.startSpan("SELECT late", { kind: SpanKind.CLIENT, attributes: { "db.system.name": "postgresql" } });
      return Promise.resolve();
    });
    request.end();
    late?.end();

    const points = await collect();
    expect(points.find((point) => point.name === REQUEST_DB_QUERIES_METRIC_NAME)?.sum).toBe(0);
  });

  it("keeps at most the newest open requests and records nothing for a forgotten one", async () => {
    const first = startRequest({ "http.method": "GET", "next.route": "/first" });
    const others = Array.from({ length: MAX_OPEN_REQUESTS }, () => startRequest());

    expect(processor.openRequestCount).toBe(MAX_OPEN_REQUESTS);
    first.end();
    for (const span of others) span.end();

    const points = await collect();
    expect(points.some((point) => point.attributes["http.route"] === "/first")).toBe(false);
    expect(points.find((point) => point.name === REQUEST_DB_QUERIES_METRIC_NAME)?.count).toBe(MAX_OPEN_REQUESTS);
    await processor.forceFlush();
    await processor.shutdown();
    expect(processor.openRequestCount).toBe(0);
  });
});
