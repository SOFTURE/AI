import { createRequire } from "node:module";
import { tmpdir } from "node:os";

import { SpanKind, trace } from "@opentelemetry/api";
import type * as Pg from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { REQUEST_DB_DURATION_METRIC_NAME, REQUEST_DB_QUERIES_METRIC_NAME, startObservability } from "../src/node/index.js";
import { resetObservabilityForTests } from "../src/node/start.js";
import { startFakePostgres, type FakePostgres } from "./fake-postgres.js";
import { startOtlpReceiver, type OtlpReceiver } from "./otlp-receiver.js";

let output: string[];
let receiver: OtlpReceiver;
let database: FakePostgres;

beforeAll(async () => {
  database = await startFakePostgres();
});

afterAll(async () => {
  await database.close();
});

beforeEach(async () => {
  output = [];
  for (const method of ["log", "error", "warn", "info", "debug"] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      output.push(args.map(String).join(" "));
    });
  }
  for (const name of Object.keys(process.env).filter((key) => key.startsWith("OTEL_"))) {
    delete process.env[name];
  }
  receiver = await startOtlpReceiver();
  process.env.OTEL_EXPORTER_OTLP_ENDPOINT = `${receiver.url}/otlp`;
});

afterEach(async () => {
  await resetObservabilityForTests();
  await receiver.close();
  vi.restoreAllMocks();
});

// A Next.js-like request: a root server span with its route, one query inside it through the app's `pg`.
async function serveRequest(): Promise<void> {
  const pg = createRequire(import.meta.url)("pg") as typeof Pg;
  const pool = new pg.Pool({ connectionString: database.url });
  const tracer = trace.getTracer("next.js");
  await tracer.startActiveSpan(
    "GET /clips",
    { kind: SpanKind.SERVER, attributes: { "http.method": "GET", "next.route": "/clips" } },
    async (span) => {
      await pool.query(`select "id" from "clips" where "note" = 'private note'`);
      span.end();
    },
  );
  await pool.end();
}

describe("startObservability with instrumentations.pg", () => {
  it("exports query spans without literals and the request's data-read metrics", async () => {
    const handle = startObservability({ serviceName: "panel", instrumentations: { pg: true } });

    await serveRequest();
    await handle.forceFlush();

    const traces = receiver.bodyOf("/otlp/v1/traces").toString("latin1");
    expect(traces.includes("SELECT clips")).toBe(true);
    expect(traces.includes(`select "id" from "clips" where "note" = ?`)).toBe(true);
    expect(traces.includes("private note")).toBe(false);
    const metrics = receiver.bodyOf("/otlp/v1/metrics").toString("latin1");
    expect(metrics.includes(REQUEST_DB_DURATION_METRIC_NAME)).toBe(true);
    expect(metrics.includes(REQUEST_DB_QUERIES_METRIC_NAME)).toBe(true);
  });

  it("patches a pg the process loaded before a later start turned the option on", async () => {
    const first = startObservability({ serviceName: "panel" });
    await serveRequest();
    await first.shutdown();
    await resetObservabilityForTests();

    const handle = startObservability({ serviceName: "panel", instrumentations: { pg: true } });
    await serveRequest();
    await handle.forceFlush();

    expect(receiver.bodyOf("/otlp/v1/traces").toString("latin1").includes("SELECT clips")).toBe(true);
  });

  it("makes no query span when the option is not set", async () => {
    const handle = startObservability({ serviceName: "panel" });

    await serveRequest();
    await handle.forceFlush();

    const traces = receiver.bodyOf("/otlp/v1/traces").toString("latin1");
    expect(traces.includes("GET /clips")).toBe(true);
    expect(traces.includes("SELECT clips")).toBe(false);
    expect(receiver.bodyOf("/otlp/v1/metrics").toString("latin1").includes("http.server.request.db")).toBe(false);
  });

  it("warns and stays off when the app has no pg package", async () => {
    vi.spyOn(process, "cwd").mockReturnValue(tmpdir());

    const handle = startObservability({ serviceName: "panel", instrumentations: { pg: true } });
    await handle.forceFlush();

    expect(output).toContain(
      "observability: instrumentations.pg is on, but the app has no pg package; query spans stay off",
    );
    expect(receiver.bodyOf("/otlp/v1/metrics").toString("latin1").includes("http.server.request.db")).toBe(false);
  });

  it("records query spans without metric export", async () => {
    process.env.OTEL_METRICS_EXPORTER = "none";
    const handle = startObservability({ serviceName: "panel", instrumentations: { pg: true } });

    await serveRequest();
    await handle.forceFlush();

    expect(receiver.bodyOf("/otlp/v1/traces").toString("latin1").includes("SELECT clips")).toBe(true);
  });
});
