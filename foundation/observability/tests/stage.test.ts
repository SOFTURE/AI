import { context, SpanStatusCode, trace } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import { InMemorySpanExporter, SimpleSpanProcessor, TracerProvider, type ReadableSpan } from "@opentelemetry/sdk-trace";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { STAGE_TRACER_NAME, traceStage, traceStageSync } from "../src/index.js";

let spans: InMemorySpanExporter;
let provider: TracerProvider;

beforeEach(() => {
  spans = new InMemorySpanExporter();
  provider = new TracerProvider({ spanProcessors: [new SimpleSpanProcessor({ exporter: spans })] });
  context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
  trace.setGlobalTracerProvider(provider);
});

afterEach(async () => {
  trace.disable();
  context.disable();
  await provider.shutdown();
});

function finished(name: string): ReadableSpan {
  const span = spans.getFinishedSpans().find((candidate) => candidate.name === name);
  if (span === undefined) throw new Error(`no finished span named ${name}`);
  return span;
}

class TripNotFoundError extends Error {
  override name = "TripNotFoundError";
}

function nextControlFlow(digest: string): Error {
  return Object.assign(new Error(digest), { digest });
}

describe("traceStage", () => {
  it("returns the result and makes one span named by the stage, from the stage tracer, with the ok outcome", async () => {
    const result = await traceStage("trips.load", () => Promise.resolve({ id: "t1" }));

    expect(result).toEqual({ id: "t1" });
    const span = finished("trips.load");
    expect(span.instrumentationScope.name).toBe(STAGE_TRACER_NAME);
    expect(span.attributes).toEqual({ "stage.outcome": "ok" });
    expect(span.status.code).toBe(SpanStatusCode.UNSET);
  });

  it("counts a returned list, bare or as the value of an ok result", async () => {
    await traceStage("trips.list", () => Promise.resolve([1, 2, 3]));
    await traceStage("trips.empty", () => Promise.resolve([]));
    await traceStage("trips.result", () => Promise.resolve({ ok: true, value: ["a", "b"] }));

    expect(finished("trips.list").attributes).toEqual({ "stage.outcome": "ok", "stage.items": 3 });
    expect(finished("trips.empty").attributes).toEqual({ "stage.outcome": "ok", "stage.items": 0 });
    expect(finished("trips.result").attributes).toEqual({ "stage.outcome": "ok", "stage.items": 2 });
  });

  it("nests the spans started inside it, a query's included, under the stage", async () => {
    await traceStage("page.trip", async () => {
      await traceStage("session.check", () => Promise.resolve(true));
      trace.getTracer("pg").startSpan("SELECT trips").end();
    });

    const stage = finished("page.trip");
    expect(finished("session.check").parentSpanContext?.spanId).toBe(stage.spanContext().spanId);
    expect(finished("SELECT trips").parentSpanContext?.spanId).toBe(stage.spanContext().spanId);
  });

  it("marks a refused result without making it an error", async () => {
    const result = await traceStage("trips.update", () => Promise.resolve({ ok: false, error: "not-owner" }));

    expect(result).toEqual({ ok: false, error: "not-owner" });
    const span = finished("trips.update");
    expect(span.attributes).toEqual({ "stage.outcome": "refused" });
    expect(span.status.code).toBe(SpanStatusCode.UNSET);
  });

  it("records an error by its class only, never its message, and rethrows it", async () => {
    const error = new TripNotFoundError("trip of owner@example.com not found");

    await expect(traceStage("trips.load", () => Promise.reject(error))).rejects.toBe(error);

    const span = finished("trips.load");
    expect(span.attributes).toEqual({ "stage.outcome": "error", "error.type": "TripNotFoundError" });
    expect(span.status).toEqual({ code: SpanStatusCode.ERROR });
    expect(span.events).toEqual([]);
    expect(JSON.stringify([span.attributes, span.status, span.events])).not.toContain("owner@example.com");
  });

  it("names a thrown value that is not an error by the convention's fallback", async () => {
    const thrown = { reason: "x" };

    // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- a thrown non-error is the case under test
    await expect(traceStage("trips.load", () => Promise.reject(thrown))).rejects.toBe(thrown);

    expect(finished("trips.load").attributes).toEqual({ "stage.outcome": "error", "error.type": "_OTHER" });
  });

  it.each([
    "NEXT_REDIRECT;replace;/login;307;",
    "NEXT_HTTP_ERROR_FALLBACK;404",
    "NEXT_NOT_FOUND",
    "DYNAMIC_SERVER_USAGE",
    "BAILOUT_TO_CLIENT_SIDE_RENDERING",
  ])("treats Next.js's %s throw as control flow, not an error, and rethrows it", async (digest) => {
    const thrown = nextControlFlow(digest);

    await expect(traceStage("session.check", () => Promise.reject(thrown))).rejects.toBe(thrown);

    const span = finished("session.check");
    expect(span.attributes).toEqual({ "stage.outcome": "control_flow" });
    expect(span.status.code).toBe(SpanStatusCode.UNSET);
  });

  it("runs the stage unchanged without a tracer provider", async () => {
    trace.disable();

    await expect(traceStage("trips.load", () => Promise.resolve(7))).resolves.toBe(7);
    expect(spans.getFinishedSpans()).toEqual([]);
  });
});

describe("traceStageSync", () => {
  it("returns the result and ends the span before returning", () => {
    const result = traceStageSync("view.build", () => ["row"]);

    expect(result).toEqual(["row"]);
    expect(finished("view.build").attributes).toEqual({ "stage.outcome": "ok", "stage.items": 1 });
  });

  it("records a refused result, an error and a Next.js redirect like the async variant", () => {
    const error = new TypeError("bad 42");
    const redirect = nextControlFlow("NEXT_REDIRECT;push;/;307;");

    traceStageSync("view.refused", () => ({ ok: false }));
    expect(() => traceStageSync("view.error", () => { throw error; })).toThrow(error);
    expect(() => traceStageSync("view.redirect", () => { throw redirect; })).toThrow(redirect);

    expect(finished("view.refused").attributes).toEqual({ "stage.outcome": "refused" });
    expect(finished("view.error").attributes).toEqual({ "stage.outcome": "error", "error.type": "TypeError" });
    expect(finished("view.error").status).toEqual({ code: SpanStatusCode.ERROR });
    expect(finished("view.redirect").attributes).toEqual({ "stage.outcome": "control_flow" });
  });
});
