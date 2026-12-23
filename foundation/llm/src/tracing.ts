import { SpanStatusCode, trace, type Span, type Tracer } from "@opentelemetry/api";
import type { CostSource, LlmOutcome, LlmUsage, ProviderError } from "./contract.js";

export const TRACER_NAME = "@softure-ai/llm";
export const STRUCTURED_SPAN_NAME = "llm.generate_structured";
export const TEXT_SPAN_NAME = "llm.generate_text";
export const STREAM_CHAT_SPAN_NAME = "llm.stream_chat";
export const EMBED_SPAN_NAME = "llm.embed_texts";
export const TOOL_CALL_EVENT_NAME = "gen_ai.tool.call";

/** The parts of a finished step's content the span reads: tool calls and their errors. */
export interface TracedStep {
  readonly content: readonly {
    readonly type: string;
    readonly toolCallId?: string;
    readonly toolName?: string;
    readonly providerExecuted?: boolean;
  }[];
}

/** The global tracer: a no-op until the app starts an OpenTelemetry SDK (e.g. @softure-ai/observability). */
export function getDefaultTracer(): Tracer {
  return trace.getTracer(TRACER_NAME);
}

/**
 * `operation` is the OpenTelemetry GenAI operation name: `generate_content` for one answer, `chat` for a streamed chat,
 * `embeddings` for vectors.
 */
export function startCallSpan(
  tracer: Tracer,
  name: string,
  request: { provider: string; model: string; operation?: "generate_content" | "chat" | "embeddings" },
): Span {
  return tracer.startSpan(name, {
    attributes: {
      "gen_ai.operation.name": request.operation ?? "generate_content",
      "gen_ai.provider.name": request.provider,
      "gen_ai.request.model": request.model,
    },
  });
}

/** Ends the span with the outcome. Never records the prompt, the output or the call's attributes. */
export function endCallSpan(
  span: Span,
  outcome: {
    code: LlmOutcome;
    model?: string;
    usage?: LlmUsage;
    costUsd?: number | null;
    costSource?: CostSource | null;
    providerError?: ProviderError;
  },
): void {
  span.setAttribute("softure.llm.outcome", outcome.code);
  if (outcome.providerError !== undefined) recordProviderError(span, outcome.providerError);
  if (outcome.model !== undefined) span.setAttribute("gen_ai.response.model", outcome.model);
  if (outcome.usage !== undefined) {
    span.setAttribute("gen_ai.usage.input_tokens", outcome.usage.inputTokens);
    span.setAttribute("gen_ai.usage.output_tokens", outcome.usage.outputTokens);
  }
  if (outcome.costUsd !== undefined && outcome.costUsd !== null) span.setAttribute("softure.llm.cost_usd", outcome.costUsd);
  if (outcome.costSource !== undefined && outcome.costSource !== null) span.setAttribute("softure.llm.cost_source", outcome.costSource);
  span.setStatus(outcome.code === "ok" ? { code: SpanStatusCode.OK } : { code: SpanStatusCode.ERROR, message: outcome.code });
  span.end();
}

/**
 * Adds the step count and one event per tool call (name, call id, step, who ran it, `ok` or `error`) to the span.
 * Never records a tool's input or output.
 */
export function recordSteps(span: Span, steps: readonly TracedStep[]): void {
  span.setAttribute("softure.llm.steps", steps.length);
  steps.forEach((step, index) => {
    const failedCallIds = new Set(step.content.filter((part) => part.type === "tool-error").map((part) => part.toolCallId));
    for (const part of step.content) {
      if (part.type !== "tool-call") continue;
      span.addEvent(TOOL_CALL_EVENT_NAME, {
        "gen_ai.tool.name": part.toolName ?? "",
        "gen_ai.tool.call.id": part.toolCallId ?? "",
        "softure.llm.step": index + 1,
        "softure.llm.tool.provider_executed": part.providerExecuted === true,
        "softure.llm.tool.outcome": failedCallIds.has(part.toolCallId) ? "error" : "ok",
      });
    }
  });
}

/** Ends the span of a call that threw an error the package does not map to a code (a bug). */
export function failCallSpan(span: Span, error: unknown): void {
  if (error instanceof Error) span.recordException(error);
  span.setStatus({ code: SpanStatusCode.ERROR, message: "unexpected error" });
  span.end();
}

/** The provider's status (when it answered one), retryability and message: never the request or the prompt. */
function recordProviderError(span: Span, providerError: ProviderError): void {
  if (providerError.statusCode !== null) span.setAttribute("softure.llm.provider.status_code", providerError.statusCode);
  span.setAttribute("softure.llm.provider.retryable", providerError.retryable);
  span.setAttribute("softure.llm.provider.message", providerError.message);
}
