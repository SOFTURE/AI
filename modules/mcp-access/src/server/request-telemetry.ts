// Opt-in request telemetry for the MCP endpoint (#2102). The route's own span and `http.server.request.duration` see
// one series, `POST /api/mcp`, so a long `subscriptions/listen` stream and a quick tool call read as the same thing.
// With `telemetry` on, the endpoint names each request on the active span and records its duration per method, tool
// and outcome in `mcp.server.operation.duration`, with the names of OpenTelemetry's MCP semantic conventions. Every
// label is bounded: a method outside the protocol and a tool the caller's access level does not serve are `_OTHER`.
// No argument, token, session id or identity is ever part of a span attribute or a label.
import { metrics, trace, type Attributes, type Histogram } from "@opentelemetry/api";
import { errorLogLabel } from "@softure-ai/core";
import type { McpServerIdentity } from "../contract.js";

/** Methods answered with a stream that stays open by design: their answer is never read or held. */
export const STREAM_METHODS: ReadonlySet<string> = new Set(["subscriptions/listen", "events/stream"]);

/** How a request ended. */
export type McpRequestOutcome =
  /** Answered without an error (a notification's empty 202 and a stream included). */
  | "ok"
  /** A `tools/call` whose result the tool marked `isError`. */
  | "tool_error"
  /** A JSON-RPC error answer (unknown method or tool, invalid params, an internal error). */
  | "protocol_error"
  /** Answered by the endpoint before the server: no or an invalid token, the rate limit, a session renewal (404). */
  | "refused";

/** The outcome of an answer and the `error.type` it carries (`null` for `ok`). */
export interface McpAnswerOutcome {
  readonly outcome: McpRequestOutcome;
  readonly errorType: string | null;
}

/** The value of a label outside its known set, as the OpenTelemetry conventions name it. */
export const OTHER_LABEL = "_OTHER";
/** The method label of a JSON-RPC batch, kept apart from single requests. */
export const BATCH_METHOD = "batch";
export const MCP_OPERATION_DURATION_METRIC = "mcp.server.operation.duration";

const METER_NAME = "@softure-ai/mcp-access";
/** The conventions' advice for `mcp.server.operation.duration`, in seconds. */
const DURATION_BUCKETS = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 30, 60, 120, 300];
const TOOL_ERROR = "tool_error";
/** An answer over this size is not parsed for its outcome: an error answer is never that large. */
const MAX_PARSED_ANSWER_BYTES = 1024 * 1024;
const SSE_DATA_PREFIX = "data:";
const OK: McpAnswerOutcome = { outcome: "ok", errorType: null };

/** The methods a client sends to a server; any other value is recorded as `_OTHER`. */
const CLIENT_METHODS: ReadonlySet<string> = new Set([
  "initialize",
  "ping",
  "server/discover",
  "subscriptions/listen",
  "events/stream",
  "tools/list",
  "tools/call",
  "resources/list",
  "resources/templates/list",
  "resources/read",
  "resources/subscribe",
  "resources/unsubscribe",
  "prompts/list",
  "prompts/get",
  "completion/complete",
  "logging/setLevel",
  "tasks/get",
  "tasks/result",
  "tasks/list",
  "tasks/cancel",
  "notifications/initialized",
  "notifications/cancelled",
  "notifications/progress",
  "notifications/roots/list_changed",
]);

/** One served request as the telemetry records it. */
export interface McpRequestRecord {
  /** The JSON-RPC method as sent (`"batch"` for an array), `null` when the body is not JSON-RPC. */
  readonly method: string | null;
  /** The bounded tool label of a `tools/call` (`toolLabel`), otherwise `null`. */
  readonly tool: string | null;
  readonly protocolVersion: string | null;
  readonly answer: McpAnswerOutcome;
  readonly durationMs: number;
}

/** The method label: a protocol method or `batch` as is, anything else (or none) `_OTHER`. */
export function methodLabel(method: string | null): string {
  return method !== null && (method === BATCH_METHOD || CLIENT_METHODS.has(method)) ? method : OTHER_LABEL;
}

/** The tool label: a name the caller's access level serves as is, any other `_OTHER`. */
export function toolLabel(tool: string, served: ReadonlySet<string> | null): string {
  return served?.has(tool) === true ? tool : OTHER_LABEL;
}

/** An answer the endpoint holds whole, with how it ended. */
export interface SettledAnswer {
  readonly response: Response;
  readonly answer: McpAnswerOutcome;
}

/**
 * The answer read whole, so its duration covers the work: the SDK returns the response at once and writes the result
 * into its body (one SSE `message` event, or JSON) when the handler finishes. The client gets the same bytes, as one
 * piece. A stream that stays open by design (`isStream`) is never read: it is judged by its status when its headers
 * are ready. A batch is its worst answer.
 */
export async function settleAnswer(response: Response, isStream: boolean): Promise<SettledAnswer> {
  if (isStream || response.body === null) return { response, answer: readStatusOutcome(response.status) };
  // A failing body is the SDK's bug: it propagates, as it would to the client.
  const bytes = new Uint8Array(await response.arrayBuffer());
  const settled = new Response(bytes, { status: response.status, statusText: response.statusText, headers: response.headers });
  if (bytes.byteLength > MAX_PARSED_ANSWER_BYTES) return { response: settled, answer: readStatusOutcome(response.status) };
  const isEventStream = response.headers.get("content-type")?.toLowerCase().includes("text/event-stream") === true;
  const messages = readMessages(new TextDecoder().decode(bytes), isEventStream);
  const failed = messages.map(readSingleOutcome).reduce<McpAnswerOutcome | null>((worst, next) => (worse(next, worst) ? next : worst), null);
  return { response: settled, answer: failed !== null && failed.outcome !== "ok" ? failed : readStatusOutcome(response.status) };
}

function readStatusOutcome(status: number): McpAnswerOutcome {
  return status >= 400 ? { outcome: "refused", errorType: String(status) } : OK;
}

/** The JSON-RPC messages of an answer: each SSE `data:` line, or the JSON body (an array for a batch). */
function readMessages(text: string, isEventStream: boolean): unknown[] {
  const parts = isEventStream
    ? text.split("\n").filter((line) => line.startsWith(SSE_DATA_PREFIX)).map((line) => line.slice(SSE_DATA_PREFIX.length))
    : [text];
  return parts.flatMap((part) => {
    const message = parseJson(part);
    return Array.isArray(message) ? (message as unknown[]) : message === undefined ? [] : [message];
  });
}

/** Records requests on the active span and in the duration histogram. A failure is logged, never thrown. */
export function createRequestTelemetry(): (record: McpRequestRecord) => void {
  // Taken on the first record: the metrics API has no proxy, so a meter taken before the app registers its SDK stays a no-op.
  let histogram: Histogram | undefined;
  return (record) => {
    try {
      const method = methodLabel(record.method);
      const attributes: Attributes = { "mcp.method.name": method };
      if (record.tool !== null) attributes["gen_ai.tool.name"] = record.tool;
      if (record.answer.errorType !== null) attributes["error.type"] = record.answer.errorType;
      trace.getActiveSpan()?.setAttributes(
        record.protocolVersion === null ? attributes : { ...attributes, "mcp.protocol.version": record.protocolVersion },
      );
      histogram ??= metrics.getMeter(METER_NAME).createHistogram(MCP_OPERATION_DURATION_METRIC, {
        description: "Duration of one MCP request as the server answered it",
        unit: "s",
        advice: { explicitBucketBoundaries: DURATION_BUCKETS },
      });
      histogram.record(record.durationMs / 1000, attributes);
    } catch (error) {
      console.error(`@softure-ai/mcp-access: recording the request telemetry failed: ${errorLogLabel(error)}`);
    }
  };
}

/** Reads the tool names served to an access level. */
export type ServedToolNamesReader = (identity: McpServerIdentity) => Promise<readonly string[]>;

/**
 * The served names per access level as a set, cached like the tool list version (the list may depend on `canWrite`
 * only). A failed read is logged and dropped from the cache, and labels the call `_OTHER`.
 */
export function createServedToolNameCache(read: ServedToolNamesReader): (identity: McpServerIdentity) => Promise<ReadonlySet<string> | null> {
  const cache = new Map<boolean, Promise<ReadonlySet<string>>>();
  return async (identity) => {
    let names = cache.get(identity.canWrite);
    if (names === undefined) {
      names = read(identity).then((list) => new Set(list));
      cache.set(identity.canWrite, names);
    }
    try {
      return await names;
    } catch (error) {
      cache.delete(identity.canWrite);
      console.error(`@softure-ai/mcp-access: reading the served tool names failed: ${errorLogLabel(error)}`);
      return null;
    }
  };
}

const RANK: Readonly<Record<McpRequestOutcome, number>> = { ok: 0, tool_error: 1, refused: 2, protocol_error: 3 };

function worse(next: McpAnswerOutcome, current: McpAnswerOutcome | null): boolean {
  return current === null || RANK[next.outcome] > RANK[current.outcome];
}

function readSingleOutcome(answer: unknown): McpAnswerOutcome {
  if (!isRecord(answer)) return OK;
  if (isRecord(answer.error)) {
    const code = answer.error.code;
    return { outcome: "protocol_error", errorType: Number.isInteger(code) ? String(code) : OTHER_LABEL };
  }
  if (isRecord(answer.result) && answer.result.isError === true) return { outcome: "tool_error", errorType: TOOL_ERROR };
  return OK;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    // An empty or broken body: judged by its status.
    return undefined;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
