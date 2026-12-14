import { SpanKind, type Histogram, type Meter } from "@opentelemetry/api";
import { hrTimeToMilliseconds } from "@opentelemetry/core";
import type { ReadableSpan, Span, SpanProcessor } from "@opentelemetry/sdk-trace";

/** Summed duration of a request's database queries; Prometheus reads `http_server_request_db_duration_seconds`. */
export const REQUEST_DB_DURATION_METRIC_NAME = "http.server.request.db.duration";

/** Number of database queries a request made; Prometheus reads `http_server_request_db_queries`. */
export const REQUEST_DB_QUERIES_METRIC_NAME = "http.server.request.db.queries";

/** Requests still open at once; past it the oldest is forgotten, so a root span that never ends costs nothing. */
export const MAX_OPEN_REQUESTS = 1_000;

const DURATION_BUCKETS = [0.001, 0.0025, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5];
const QUERY_BUCKETS = [1, 2, 5, 10, 20, 50, 100, 200];

type OpenRequest = { durationMs: number; queries: number };

/**
 * Adds up the PostgreSQL query spans under each request this process serves and records, when the request's root
 * server span ends, the summed query time and the query count by method and route (the attributes
 * `ServerSpanMetricsProcessor` uses). A query span that ends after its request (a stream finished later) is left
 * out. Requests that made no query record zero, so the count of the histogram is the request count.
 */
export class RequestDbTimeProcessor implements SpanProcessor {
  private readonly duration: Histogram;
  private readonly queries: Histogram;
  private readonly open = new Map<string, OpenRequest>();

  constructor(meter: Meter) {
    this.duration = meter.createHistogram(REQUEST_DB_DURATION_METRIC_NAME, {
      unit: "s",
      description: "Summed duration of the database queries a request made",
      advice: { explicitBucketBoundaries: DURATION_BUCKETS },
    });
    this.queries = meter.createHistogram(REQUEST_DB_QUERIES_METRIC_NAME, {
      unit: "{query}",
      description: "Number of database queries a request made",
      advice: { explicitBucketBoundaries: QUERY_BUCKETS },
    });
  }

  onStart(span: Span): void {
    if (!isLocalRootServerSpan(span)) return;
    if (this.open.size >= MAX_OPEN_REQUESTS) {
      const oldest = this.open.keys().next();
      if (oldest.done !== true) this.open.delete(oldest.value);
    }
    this.open.set(span.spanContext().traceId, { durationMs: 0, queries: 0 });
  }

  onEnd(span: ReadableSpan): void {
    const traceId = span.spanContext().traceId;
    if (isLocalRootServerSpan(span)) {
      const request = this.open.get(traceId);
      if (request === undefined) return;
      this.open.delete(traceId);
      const attributes = readRequestAttributes(span);
      this.duration.record(request.durationMs / 1000, attributes);
      this.queries.record(request.queries, attributes);
      return;
    }
    if (span.kind !== SpanKind.CLIENT || span.attributes["db.system.name"] !== "postgresql") return;
    const request = this.open.get(traceId);
    if (request === undefined) return;
    request.durationMs += hrTimeToMilliseconds(span.duration);
    request.queries += 1;
  }

  /** Requests whose root span has started and not ended; tests only. */
  get openRequestCount(): number {
    return this.open.size;
  }

  forceFlush(): Promise<void> {
    return Promise.resolve();
  }

  shutdown(): Promise<void> {
    this.open.clear();
    return Promise.resolve();
  }
}

function isLocalRootServerSpan(span: Pick<ReadableSpan, "kind" | "parentSpanContext">): boolean {
  if (span.kind !== SpanKind.SERVER) return false;
  const parent = span.parentSpanContext;
  return parent === undefined || parent.isRemote === true;
}

function readRequestAttributes(span: ReadableSpan): Record<string, string> {
  const method = span.attributes["http.request.method"] ?? span.attributes["http.method"];
  const route = span.attributes["http.route"] ?? span.attributes["next.route"];
  return {
    "http.request.method": typeof method === "string" ? method : "_OTHER",
    ...(typeof route === "string" ? { "http.route": route } : {}),
  };
}
