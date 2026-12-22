import { SpanKind, trace } from "@opentelemetry/api";
import { TracerProvider, InMemorySpanExporter, SimpleSpanProcessor } from "@opentelemetry/sdk-trace";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { registerObservability } from "../src/next/index.js";
import { startObservability } from "../src/node/index.js";
import { getPath, StableHttpAttributesProcessor } from "../src/node/stable-http-attributes.js";
import { resetObservabilityForTests } from "../src/node/start.js";
import { startOtlpReceiver, type OtlpReceiver } from "./otlp-receiver.js";

function createTracer(options?: { copyStableNames: boolean }) {
  const exporter = new InMemorySpanExporter();
  const provider = new TracerProvider({
    spanProcessors: [new StableHttpAttributesProcessor(options), new SimpleSpanProcessor({ exporter })],
  });
  return { tracer: provider.getTracer("test"), exporter };
}

describe("StableHttpAttributesProcessor", () => {
  it("copies the legacy server attributes onto their stable names and keeps the legacy keys", () => {
    const { tracer, exporter } = createTracer();

    const span = tracer.startSpan("GET /orders", {
      kind: SpanKind.SERVER,
      attributes: { "http.method": "GET", "http.target": "/orders?token=secret" },
    });
    span.setAttribute("http.status_code", 503);
    span.end();

    expect(exporter.getFinishedSpans()[0]?.attributes).toEqual({
      "http.method": "GET",
      "http.request.method": "GET",
      "http.target": "/orders",
      "url.path": "/orders",
      "url.query": "REDACTED",
      "http.status_code": 503,
      "http.response.status_code": 503,
    });
  });

  it("keeps a stable key the span already has", () => {
    const { tracer, exporter } = createTracer();

    const span = tracer.startSpan("GET /", {
      kind: SpanKind.SERVER,
      attributes: { "http.status_code": 500, "http.response.status_code": 502, "http.target": "/a", "url.path": "/b" },
    });
    span.end();

    const attributes = exporter.getFinishedSpans()[0]?.attributes;
    expect(attributes?.["http.response.status_code"]).toBe(502);
    expect(attributes?.["url.path"]).toBe("/b");
  });

  it("leaves a client span untouched", () => {
    const { tracer, exporter } = createTracer();

    const span = tracer.startSpan("fetch", { kind: SpanKind.CLIENT, attributes: { "http.method": "POST" } });
    span.setAttribute("http.status_code", 201);
    span.end();

    expect(exporter.getFinishedSpans()[0]?.attributes).toEqual({ "http.method": "POST", "http.status_code": 201 });
  });

  it("drops the query string of a server span's http.target", () => {
    const { tracer, exporter } = createTracer();

    tracer.startSpan("GET", { kind: SpanKind.SERVER, attributes: { "http.target": "/x?name=secret" } }).end();

    const attributes = exporter.getFinishedSpans()[0]?.attributes;
    expect(attributes).toEqual({ "http.target": "/x", "url.path": "/x", "url.query": "REDACTED" });
    expect(JSON.stringify(attributes)).not.toContain("secret");
  });

  it("drops the query string when the stable names are not copied", () => {
    const { tracer, exporter } = createTracer({ copyStableNames: false });

    const span = tracer.startSpan("GET", {
      kind: SpanKind.SERVER,
      attributes: { "http.method": "GET", "http.target": "/x?name=secret", "url.query": "name=secret" },
    });
    span.setAttribute("http.status_code", 200);
    span.end();

    expect(exporter.getFinishedSpans()[0]?.attributes).toEqual({
      "http.method": "GET",
      "http.target": "/x",
      "url.path": "/x",
      "url.query": "REDACTED",
      "http.status_code": 200,
    });
  });

  it("keeps the form of a full-URL target and only drops its query", () => {
    const { tracer, exporter } = createTracer();

    tracer
      .startSpan("GET", { kind: SpanKind.SERVER, attributes: { "http.target": "http://example.com/a?token=secret" } })
      .end();

    expect(exporter.getFinishedSpans()[0]?.attributes).toEqual({
      "http.target": "http://example.com/a",
      "url.path": "/a",
      "url.query": "REDACTED",
    });
  });

  it("leaves a target without a query as it is and sets no url.query", () => {
    const { tracer, exporter } = createTracer();

    tracer.startSpan("GET", { kind: SpanKind.SERVER, attributes: { "http.target": "/orders" } }).end();

    expect(exporter.getFinishedSpans()[0]?.attributes).toEqual({ "http.target": "/orders", "url.path": "/orders" });
  });

  it("leaves the query of a client span's http.target alone", () => {
    const { tracer, exporter } = createTracer();

    tracer.startSpan("fetch", { kind: SpanKind.CLIENT, attributes: { "http.target": "/x?a=1" } }).end();

    expect(exporter.getFinishedSpans()[0]?.attributes).toEqual({ "http.target": "/x?a=1" });
  });

  it("cuts the query from a Next.js fetch span's name and next.span_name", () => {
    const { tracer, exporter } = createTracer();
    const url = "https://api.example/orders?api_key=SECRET";

    tracer
      .startSpan(`fetch GET ${url}`, {
        kind: SpanKind.CLIENT,
        attributes: { "url.full": url, "next.span_name": `fetch GET ${url}`, "next.span_type": "AppRender.fetch" },
      })
      .end();

    const span = exporter.getFinishedSpans()[0];
    expect(span?.name).toBe("fetch GET https://api.example/orders");
    expect(span?.attributes).toEqual({
      "url.full": "https://api.example/orders",
      "url.query": "REDACTED",
      "next.span_name": "fetch GET https://api.example/orders",
      "next.span_type": "AppRender.fetch",
    });
  });

  it("adds nothing to a server span without HTTP attributes", () => {
    const { tracer, exporter } = createTracer();

    tracer.startSpan("job", { kind: SpanKind.SERVER }).end();

    expect(exporter.getFinishedSpans()[0]?.attributes).toEqual({});
  });
});

describe("getPath", () => {
  it.each([
    ["/orders?token=secret", "/orders"],
    ["/", "/"],
    ["http://example.com/a/b?c=1", "/a/b"],
    ["", "/"],
  ])("reads the path of %j as %j", (target, path) => {
    expect(getPath(target)).toBe(path);
  });
});

describe("traces.stableHttpAttributes", () => {
  let receiver: OtlpReceiver | undefined;

  beforeEach(() => {
    for (const method of ["log", "error", "warn"] as const) {
      vi.spyOn(console, method).mockImplementation(() => undefined);
    }
    for (const name of Object.keys(process.env).filter((key) => key.startsWith("OTEL_"))) {
      delete process.env[name];
    }
  });

  afterEach(async () => {
    await resetObservabilityForTests();
    await receiver?.close();
    receiver = undefined;
    vi.restoreAllMocks();
  });

  function endServerSpan(): void {
    trace
      .getTracer("next.js")
      .startSpan("GET /orders", {
        kind: SpanKind.SERVER,
        attributes: { "http.method": "GET", "http.target": "/orders?place=secret" },
      })
      .end();
  }

  it("is on by default in registerObservability", async () => {
    receiver = await startOtlpReceiver();
    const handle = await registerObservability({ serviceName: "my-service", endpoint: receiver.url });

    endServerSpan();
    await handle?.forceFlush();

    const body = receiver.bodyOf("/v1/traces");
    expect(body.includes("http.request.method")).toBe(true);
    expect(body.includes("secret")).toBe(false);
  });

  it("is off when registerObservability gets false", async () => {
    receiver = await startOtlpReceiver();
    const handle = await registerObservability({
      serviceName: "my-service",
      endpoint: receiver.url,
      traces: { stableHttpAttributes: false },
    });

    endServerSpan();
    await handle?.forceFlush();

    const body = receiver.bodyOf("/v1/traces");
    expect(body.includes("GET /orders")).toBe(true);
    expect(body.includes("http.request.method")).toBe(false);
    expect(body.includes("secret")).toBe(false);
  });

  it("is off by default in startObservability", async () => {
    receiver = await startOtlpReceiver();
    const handle = startObservability({ serviceName: "my-service", endpoint: receiver.url });

    endServerSpan();
    await handle.forceFlush();

    const body = receiver.bodyOf("/v1/traces");
    expect(body.includes("GET /orders")).toBe(true);
    expect(body.includes("http.request.method")).toBe(false);
    expect(body.includes("secret")).toBe(false);
  });
});
