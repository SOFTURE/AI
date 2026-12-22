// Spans other libraries make (Next.js route spans) record errors themselves; in label mode the processor keeps their
// messages out of the exported exception events and status.
import { SpanStatusCode } from "@opentelemetry/api";
import { InMemorySpanExporter, SimpleSpanProcessor, TracerProvider } from "@opentelemetry/sdk-trace";
import { afterEach, describe, expect, it } from "vitest";

import { configureLogging, resetLoggingForTests } from "../src/logger.js";
import { SpanErrorDetailsProcessor } from "../src/node/span-error-details.js";

const SECRET_ERROR = 'invalid input syntax for type uuid: "secret"';

function createTracer(scope = "next.js") {
  const exporter = new InMemorySpanExporter();
  const provider = new TracerProvider({
    spanProcessors: [new SpanErrorDetailsProcessor(), new SimpleSpanProcessor({ exporter })],
  });
  return { tracer: provider.getTracer(scope), exporter };
}

afterEach(() => {
  resetLoggingForTests();
});

describe("SpanErrorDetailsProcessor", () => {
  it("records a span's error as its label and keeps the message out of the status in label mode", () => {
    configureLogging({ errorDetails: "label" });
    const { tracer, exporter } = createTracer();

    const span = tracer.startSpan("GET /orders/[id]");
    const error = new TypeError(SECRET_ERROR);
    span.recordException(error);
    span.recordException(SECRET_ERROR);
    span.setStatus({ code: SpanStatusCode.ERROR, message: error.message });
    span.end();

    const [exported] = exporter.getFinishedSpans();
    expect(JSON.stringify([exported?.status, exported?.events, exported?.attributes])).not.toContain("secret");
    expect(exported?.status).toEqual({ code: SpanStatusCode.ERROR, message: "TypeError" });
    expect(exported?.events.map((event) => event.attributes?.["exception.message"])).toEqual([
      "TypeError",
      "non-Error string (text withheld in label mode)",
    ]);
    expect(exported?.events[0]?.attributes?.["exception.type"]).toBe("TypeError");
  });

  it("drops a status message given without a recorded error in label mode", () => {
    configureLogging({ errorDetails: "label" });
    const { tracer, exporter } = createTracer();

    tracer.startSpan("render").setStatus({ code: SpanStatusCode.ERROR, message: SECRET_ERROR }).end();

    expect(exporter.getFinishedSpans()[0]?.status).toEqual({ code: SpanStatusCode.ERROR });
  });

  it("keeps the code-only status of a query span", () => {
    configureLogging({ errorDetails: "label" });
    const { tracer, exporter } = createTracer("@opentelemetry/instrumentation-pg");

    const span = tracer.startSpan("SELECT reels");
    span.recordException("PostgreSQL error of type 'error' occurred (code: 22P02)");
    span.setStatus({ code: SpanStatusCode.ERROR, message: "PostgreSQL error (code: 22P02)" });
    span.end();

    expect(exporter.getFinishedSpans()[0]?.status.message).toBe("PostgreSQL error (code: 22P02)");
  });

  it("leaves errors as they are in full mode", () => {
    const { tracer, exporter } = createTracer();

    const span = tracer.startSpan("GET /orders/[id]");
    span.recordException(new TypeError(SECRET_ERROR));
    span.setStatus({ code: SpanStatusCode.ERROR, message: SECRET_ERROR });
    span.end();

    const [exported] = exporter.getFinishedSpans();
    expect(exported?.status.message).toBe(SECRET_ERROR);
    expect(exported?.events[0]?.attributes?.["exception.message"]).toBe(SECRET_ERROR);
  });
});
