import { SpanKind } from "@opentelemetry/api";
import type { Span, SpanProcessor } from "@opentelemetry/sdk-trace";

// Legacy HTTP server attribute → its stable name (semantic conventions 1.23+).
const STABLE_NAMES = [
  ["http.status_code", "http.response.status_code"],
  ["http.method", "http.request.method"],
] as const;

const LEGACY_TARGET = "http.target";
// A client span's full URL: stable and legacy name.
const CLIENT_URLS = ["url.full", "http.url"] as const;
// Next.js names a fetch span `fetch GET <full URL>` and repeats the name in this attribute.
const NEXT_SPAN_NAME = "next.span_name";
// A query in free text: from the `?` to the next whitespace.
const QUERY_IN_TEXT = /\?\S*/g;
const STABLE_PATH = "url.path";
const STABLE_QUERY = "url.query";
const REDACTED = "REDACTED";

export type StableHttpAttributesOptions = {
  /** Copy the legacy attributes onto their stable names. Default `true`; the query string is dropped either way. */
  copyStableNames?: boolean;
};

/**
 * Copies the legacy HTTP server attributes Next.js still emits (`http.status_code`, `http.method`, `http.target`) onto
 * their stable names while the span is still writable, so queries on `http.response.status_code` match. The legacy
 * keys stay; a stable key the span already has is kept. `url.path` never carries the query string.
 *
 * A server span's `http.target` loses its query string, and the span gets `url.query=REDACTED`, as `node:http` spans
 * do: a query can carry names a user typed or reset and unsubscribe tokens.
 *
 * A client span (an outgoing `fetch` or `node:http` request) loses the query string of its `url.full` (and legacy
 * `http.url`) and gets `url.query=REDACTED` for the same reason: a query can carry an API key or a token. Its name and
 * `next.span_name` lose a query too, since Next.js names a fetch span after the full URL.
 */
export class StableHttpAttributesProcessor implements SpanProcessor {
  private readonly isCopyingStableNames: boolean;

  constructor(options: StableHttpAttributesOptions = {}) {
    this.isCopyingStableNames = options.copyStableNames ?? true;
  }

  onStart(): void {
    // Nothing to do: Next.js sets the status code only just before the span ends.
  }

  onEnding(span: Span): void {
    if (span.kind === SpanKind.CLIENT) {
      redactClientQuery(span);
      return;
    }
    if (span.kind !== SpanKind.SERVER) {
      return;
    }
    const target = span.attributes[LEGACY_TARGET];
    const hasQuery = typeof target === "string" && target.includes("?");
    if (this.isCopyingStableNames || hasQuery) {
      copyStablePath(span, target);
    }
    if (this.isCopyingStableNames) {
      copyStableNames(span);
    }
    if (hasQuery) {
      span.setAttribute(LEGACY_TARGET, target.slice(0, target.indexOf("?")));
      span.setAttribute(STABLE_QUERY, REDACTED);
    }
  }

  onEnd(): void {
    // The span is read-only here; the copy happened in onEnding.
  }

  forceFlush(): Promise<void> {
    return Promise.resolve();
  }

  shutdown(): Promise<void> {
    return Promise.resolve();
  }
}

function redactClientQuery(span: Span): void {
  let hasQuery = false;
  for (const name of CLIENT_URLS) {
    const url = span.attributes[name];
    if (typeof url === "string" && url.includes("?")) {
      span.setAttribute(name, url.slice(0, url.indexOf("?")));
      hasQuery = true;
    }
  }
  if (span.name.includes("?")) {
    span.updateName(span.name.replace(QUERY_IN_TEXT, ""));
    hasQuery = true;
  }
  const nextName = span.attributes[NEXT_SPAN_NAME];
  if (typeof nextName === "string" && nextName.includes("?")) {
    span.setAttribute(NEXT_SPAN_NAME, nextName.replace(QUERY_IN_TEXT, ""));
    hasQuery = true;
  }
  if (hasQuery || span.attributes[STABLE_QUERY] !== undefined) {
    span.setAttribute(STABLE_QUERY, REDACTED);
  }
}

function copyStableNames(span: Span): void {
  for (const [legacy, stable] of STABLE_NAMES) {
    const value = span.attributes[legacy];
    if (value !== undefined && span.attributes[stable] === undefined) {
      span.setAttribute(stable, value);
    }
  }
}

function copyStablePath(span: Span, target: unknown): void {
  if (typeof target === "string" && span.attributes[STABLE_PATH] === undefined) {
    span.setAttribute(STABLE_PATH, getPath(target));
  }
}

/** The path of an `http.target`, which is a path with its query, or on some servers a full URL. */
export function getPath(target: string): string {
  try {
    // The base only makes a relative target parseable; for a full URL it is ignored.
    return new URL(target, "http://localhost").pathname;
  } catch {
    return target.split("?")[0] ?? "";
  }
}
