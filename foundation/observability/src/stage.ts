import { SpanStatusCode, trace, type Span } from "@opentelemetry/api";

/** The tracer (instrumentation scope) of the spans `traceStage` and `traceStageSync` make. */
export const STAGE_TRACER_NAME = "@softure-ai/observability/stage";

/**
 * `stage.outcome` of a stage span: `ok`, `refused` (the stage returned `{ ok: false }`), `error` (it threw), or
 * `control_flow` (it threw one of Next.js's redirect, not-found or dynamic-rendering signals, which are not failures).
 */
export type StageOutcome = "ok" | "refused" | "error" | "control_flow";

// The digests Next.js puts on the errors it throws to steer rendering: redirect() and permanentRedirect(),
// notFound(), forbidden() and unauthorized() (and the older not-found digest), a dynamic API during a static render,
// and a bailout to client-side rendering.
const NEXT_CONTROL_FLOW_DIGESTS = [
  "NEXT_REDIRECT",
  "NEXT_HTTP_ERROR_FALLBACK",
  "NEXT_NOT_FOUND",
  "DYNAMIC_SERVER_USAGE",
  "BAILOUT_TO_CLIENT_SIDE_RENDERING",
];

/** `error.type` for a thrown value that is not an `Error`, as the semantic conventions name it. */
const OTHER_ERROR_TYPE = "_OTHER";

/**
 * Runs `run` inside an active span named `name`, so the spans it starts (its queries included) nest under it, and
 * returns its result. The span records `stage.outcome` and, for a returned list (bare, or the `value` of an
 * `{ ok: true }` result), its length as `stage.items`. A thrown error sets `error.type` to its class and an error
 * status, never its message, and is rethrown; a Next.js redirect or not-found is rethrown as control flow. Without a
 * tracer provider `run` runs unchanged.
 */
export async function traceStage<T>(name: string, run: () => Promise<T>): Promise<T> {
  return trace.getTracer(STAGE_TRACER_NAME).startActiveSpan(name, async (span) => {
    try {
      const result = await run();
      describeResult(span, result);
      return result;
    } catch (error) {
      describeThrow(span, error);
      throw error;
    } finally {
      span.end();
    }
  });
}

/** `traceStage` for a synchronous stage (building a view from data already read). */
export function traceStageSync<T>(name: string, run: () => T): T {
  return trace.getTracer(STAGE_TRACER_NAME).startActiveSpan(name, (span) => {
    try {
      const result = run();
      describeResult(span, result);
      return result;
    } catch (error) {
      describeThrow(span, error);
      throw error;
    } finally {
      span.end();
    }
  });
}

function describeResult(span: Span, result: unknown): void {
  const isRefused = isRecord(result) && result.ok === false;
  span.setAttribute("stage.outcome", isRefused ? "refused" : "ok");
  const items = countItems(result);
  if (items !== undefined) {
    span.setAttribute("stage.items", items);
  }
}

function describeThrow(span: Span, error: unknown): void {
  if (isNextControlFlow(error)) {
    span.setAttribute("stage.outcome", "control_flow");
    return;
  }
  span.setAttribute("stage.outcome", "error");
  span.setAttribute("error.type", error instanceof Error ? error.name : OTHER_ERROR_TYPE);
  span.setStatus({ code: SpanStatusCode.ERROR });
}

function countItems(result: unknown): number | undefined {
  if (Array.isArray(result)) return result.length;
  if (isRecord(result) && result.ok === true && Array.isArray(result.value)) return result.value.length;
  return undefined;
}

function isNextControlFlow(error: unknown): boolean {
  if (!isRecord(error) || typeof error.digest !== "string") return false;
  const digest = error.digest;
  return NEXT_CONTROL_FLOW_DIGESTS.some((prefix) => digest === prefix || digest.startsWith(`${prefix};`));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
