// Request telemetry (#2102): with `telemetry` on, each request's method, bounded tool, protocol version and error
// type land on the active span, and its duration in `mcp.server.operation.duration` by method, tool and error type.
// Never an argument, the token or the session id; nothing at all without the option.
import { context, metrics, trace } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import { AggregationTemporality, InMemoryMetricExporter, MeterProvider, PeriodicExportingMetricReader } from "@opentelemetry/sdk-metrics";
import { InMemorySpanExporter, SimpleSpanProcessor, TracerProvider } from "@opentelemetry/sdk-trace";
import { McpServer } from "@modelcontextprotocol/server";
import {
  createMcpEndpoint,
  createMcpServerFactory,
  issueAccessToken,
  MCP_OPERATION_DURATION_METRIC,
  type McpRequestDiagnostic,
  type McpServerFactory,
} from "@softure-ai/mcp-access/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { callTool, createMcpRequest, createTestMcp, createUser, listTools, type TestMcp } from "./support.js";

const SECRET_ARGUMENT = "a-private-note-text";
const SLOW_TOOL_MS = 200;
const contextManager = new AsyncLocalStorageContextManager();
const spanExporter = new InMemorySpanExporter();
const tracerProvider = new TracerProvider({ spanProcessors: [new SimpleSpanProcessor({ exporter: spanExporter })] });
const tracer = tracerProvider.getTracer("test");
const metricExporter = new InMemoryMetricExporter(AggregationTemporality.DELTA);
const metricReader = new PeriodicExportingMetricReader({ exporter: metricExporter, exportIntervalMillis: 3_600_000 });
const meterProvider = new MeterProvider({ readers: [metricReader] });

interface Point {
  readonly attributes: Record<string, unknown>;
  readonly count: number;
}

function registerTools(server: McpServer, identity: { canWrite: boolean }): void {
  server.registerTool("whoami", { description: "Says whose account this is." }, () => ({ content: [{ type: "text", text: "you" }] }));
  server.registerTool("slow", { description: "Takes its time." }, async () => {
    await new Promise((resolve) => setTimeout(resolve, SLOW_TOOL_MS));
    return { content: [{ type: "text", text: "done" }] };
  });
  server.registerTool("fail", { description: "Always fails." }, () => ({ content: [{ type: "text", text: "no" }], isError: true }));
  if (identity.canWrite) {
    server.registerTool("add_note", { description: "Adds a note.", inputSchema: z.object({ text: z.string() }) }, () => ({ content: [{ type: "text", text: "noted" }] }));
  }
}

const factory = createMcpServerFactory({ name: "acme", registerTools });
/** A hand-written factory without `servedToolNames`: the endpoint lists its tools itself. */
const plainFactory: McpServerFactory = (identity) => {
  const server = new McpServer({ name: "acme", version: "1.0.0" });
  registerTools(server, identity);
  return server;
};

beforeAll(() => {
  contextManager.enable();
  context.setGlobalContextManager(contextManager);
  trace.setGlobalTracerProvider(tracerProvider);
  metrics.setGlobalMeterProvider(meterProvider);
});

afterAll(async () => {
  await Promise.all([tracerProvider.shutdown(), meterProvider.shutdown()]);
  trace.disable();
  metrics.disable();
  context.disable();
});

/** The duration points recorded since the last collection. */
async function collectDurations(): Promise<Point[]> {
  metricExporter.reset();
  await metricReader.forceFlush();
  const points: Point[] = [];
  for (const batch of metricExporter.getMetrics()) {
    for (const scope of batch.scopeMetrics) {
      for (const metric of scope.metrics) {
        if (metric.descriptor.name !== MCP_OPERATION_DURATION_METRIC) continue;
        expect(metric.descriptor.unit).toBe("s");
        for (const point of metric.dataPoints) {
          const value = point.value as { count: number };
          points.push({ attributes: { ...point.attributes }, count: value.count });
        }
      }
    }
  }
  return points;
}

describe("request telemetry", () => {
  let test: TestMcp;
  let readToken: string;
  let writeToken: string;
  let entries: McpRequestDiagnostic[];

  beforeEach(async () => {
    test = await createTestMcp();
    const alice = await createUser(test.database, "alice@example.com");
    const read = await issueAccessToken(test.ctx, { userId: alice, name: "Laptop", canWrite: false });
    const write = await issueAccessToken(test.ctx, { userId: alice, name: "Desk", canWrite: true });
    if (!read.ok || !write.ok) throw new Error("issue failed");
    readToken = read.value.token;
    writeToken = write.value.token;
    entries = [];
    spanExporter.reset();
    await collectDurations();
  });
  afterEach(async () => {
    await test.database.close();
  });

  /** Serves one request inside an active server span, as the app's HTTP instrumentation would. */
  async function send(
    body: unknown,
    options: { token?: string | null; telemetry?: boolean; createServer?: McpServerFactory; headers?: Record<string, string> } = {},
  ): Promise<{ response: Response; span: Record<string, unknown> }> {
    const endpoint = createMcpEndpoint({
      createServer: options.createServer ?? factory,
      telemetry: options.telemetry ?? true,
      diagnostics: (entry) => entries.push(entry),
    });
    const token = options.token === undefined ? readToken : options.token;
    const base = createMcpRequest(body, token === null ? {} : { token });
    const headers = new Headers(base.headers);
    for (const [name, value] of Object.entries(options.headers ?? {})) headers.set(name, value);
    const response = await tracer.startActiveSpan("POST /api/mcp", async (span) => {
      try {
        return await endpoint(test.ctx, new Request(base, { headers }));
      } finally {
        span.end();
      }
    });
    const [finished] = spanExporter.getFinishedSpans();
    spanExporter.reset();
    return { response, span: { ...finished?.attributes } };
  }

  it("names a served tool call on the span and records its duration", async () => {
    const { response, span } = await send(callTool("whoami"), { headers: { "mcp-protocol-version": "2025-06-18" } });
    expect(response.status).toBe(200);
    expect(span).toEqual({ "mcp.method.name": "tools/call", "gen_ai.tool.name": "whoami", "mcp.protocol.version": "2025-06-18" });
    expect(await collectDurations()).toEqual([{ attributes: { "mcp.method.name": "tools/call", "gen_ai.tool.name": "whoami" }, count: 1 }]);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ method: "tools/call", tool: "whoami", outcome: "ok", status: 200 });
    expect(entries[0]?.durationMs).toBeGreaterThanOrEqual(0);
  });

  it("measures until the answer is whole, so the tool's own work is in the duration", async () => {
    const { response } = await send(callTool("slow"));
    expect(await response.text()).toContain("done");
    expect(entries[0]?.durationMs).toBeGreaterThanOrEqual(SLOW_TOOL_MS);
    metricExporter.reset();
    await metricReader.forceFlush();
    const point = metricExporter.getMetrics()[0]?.scopeMetrics[0]?.metrics.find((metric) => metric.descriptor.name === MCP_OPERATION_DURATION_METRIC)?.dataPoints[0];
    expect((point?.value as { sum: number } | undefined)?.sum).toBeGreaterThanOrEqual(SLOW_TOOL_MS / 1000);
  });

  it("records a tool's own error as tool_error", async () => {
    const { span } = await send(callTool("fail"));
    expect(span).toEqual({ "mcp.method.name": "tools/call", "gen_ai.tool.name": "fail", "error.type": "tool_error" });
    expect(await collectDurations()).toEqual([
      { attributes: { "mcp.method.name": "tools/call", "gen_ai.tool.name": "fail", "error.type": "tool_error" }, count: 1 },
    ]);
    expect(entries[0]?.outcome).toBe("tool_error");
  });

  it("records a tool the caller's access level does not serve as _OTHER, never by its sent name", async () => {
    await send(callTool("drop_all_tables", { text: SECRET_ARGUMENT }));
    await send(callTool("add_note", { text: SECRET_ARGUMENT }));
    expect(await collectDurations()).toEqual([
      { attributes: { "mcp.method.name": "tools/call", "gen_ai.tool.name": "_OTHER", "error.type": "-32602" }, count: 2 },
    ]);
    expect(entries.map((entry) => entry.outcome)).toEqual(["protocol_error", "protocol_error"]);
  });

  it("labels the write tool by name for a token that may write", async () => {
    await send(callTool("add_note", { text: SECRET_ARGUMENT }), { token: writeToken });
    expect(await collectDurations()).toEqual([{ attributes: { "mcp.method.name": "tools/call", "gen_ai.tool.name": "add_note" }, count: 1 }]);
  });

  it("bounds the tool label of a hand-written factory by listing its tools once per access level", async () => {
    await send(callTool("whoami"), { createServer: plainFactory });
    await send(callTool("made_up"), { createServer: plainFactory });
    const tools = (await collectDurations()).map((point) => point.attributes["gen_ai.tool.name"]).sort();
    expect(tools).toEqual(["_OTHER", "whoami"]);
  });

  it("records a method outside the protocol as _OTHER with its JSON-RPC error code", async () => {
    const { span } = await send({ jsonrpc: "2.0", id: 1, method: "admin/secrets", params: {} });
    expect(span).toEqual({ "mcp.method.name": "_OTHER", "error.type": "-32601" });
    expect(await collectDurations()).toEqual([{ attributes: { "mcp.method.name": "_OTHER", "error.type": "-32601" }, count: 1 }]);
    expect(entries[0]).toMatchObject({ method: "admin/secrets", outcome: "protocol_error" });
  });

  it("records a refused request by its status, with no tool", async () => {
    const { response, span } = await send(callTool("whoami"), { token: null });
    expect(response.status).toBe(401);
    expect(span).toEqual({ "mcp.method.name": "tools/call", "error.type": "401" });
    expect(await collectDurations()).toEqual([{ attributes: { "mcp.method.name": "tools/call", "error.type": "401" }, count: 1 }]);
    expect(entries[0]?.outcome).toBe("refused");
  });

  it("records a batch under its own method value", async () => {
    await send([listTools(1), callTool("whoami", {}, 2)]);
    const points = await collectDurations();
    expect(points).toHaveLength(1);
    expect(points[0]?.attributes["mcp.method.name"]).toBe("batch");
    expect(points[0]?.attributes["gen_ai.tool.name"]).toBeUndefined();
  });

  it("records a subscriptions/listen stream under its own method without reading the stream", async () => {
    const { response } = await send(
      { jsonrpc: "2.0", id: 1, method: "subscriptions/listen", params: { filter: { toolsListChanged: true } } },
      { headers: { "mcp-protocol-version": "2026-07-28" } },
    );
    await response.body?.cancel();
    const points = await collectDurations();
    expect(points.map((point) => point.attributes["mcp.method.name"])).toEqual(["subscriptions/listen"]);
    expect(points[0]?.attributes["gen_ai.tool.name"]).toBeUndefined();
  });

  it("never puts the token, an argument or a session id in a span or a label", async () => {
    const { span } = await send(callTool("drop_all_tables", { text: SECRET_ARGUMENT }), { headers: { "mcp-session-id": "session-xyz" } });
    const recorded = JSON.stringify([span, await collectDurations()]);
    expect(recorded).not.toContain(SECRET_ARGUMENT);
    expect(recorded).not.toContain(readToken);
    expect(recorded).not.toContain("session-xyz");
    expect(recorded).not.toContain("drop_all_tables");
  });

  it("records nothing without the option", async () => {
    const { span } = await send(callTool("whoami"), { telemetry: false });
    expect(span).toEqual({});
    expect(await collectDurations()).toEqual([]);
    expect(entries[0]).toMatchObject({ outcome: "ok" });
  });
});
