import { ok, systemClock, type Clock } from "@softure-ai/core";
import type { Tracer } from "@opentelemetry/api";
import {
  AISDKError,
  generateText as sdkGenerateText,
  isStepCount,
  NoObjectGeneratedError,
  Output,
  ToolChoiceViolationError,
  type LanguageModel,
  type LanguageModelUsage,
  type ToolSet,
} from "ai";
import type { z } from "zod";
import type {
  CostSource,
  LlmCallHook,
  LlmErrorCode,
  LlmResult,
  LlmUsage,
  ModelPricing,
  ProviderError,
  StructuredResult,
  TextResult,
  UsageRecord,
} from "./contract.js";
import {
  endCallSpan,
  failCallSpan,
  getDefaultTracer,
  recordSteps,
  startCallSpan,
  STRUCTURED_SPAN_NAME,
  TEXT_SPAN_NAME,
  type TracedStep,
} from "./tracing.js";
import { readProviderError, toLlmFailure } from "./provider-error.js";
import { startStreamChat, type ChatRequest, type ChatStream } from "./stream-chat.js";
import { resolveCost, sumProviderCost, sumUsage, toLlmUsage } from "./usage.js";

const DEFAULT_TIMEOUT_MS = 30_000;

/**
 * A model object built with an AI SDK provider. A bare model id (the SDK's gateway) is not accepted: the gateway
 * throws errors of its own package, and the app picks its provider explicitly.
 */
export type LlmModel = Exclude<LanguageModel, string>;

export interface LlmOptions {
  /** The model the app built with an AI SDK provider, e.g. `createOpenRouter({ apiKey })("openai/gpt-5-mini")`. */
  readonly model: LlmModel;
  /** Model id → USD per million tokens; a model without an entry has `costUsd: null`. */
  readonly pricing?: ModelPricing;
  /** Called after every call that reached the model and reported usage; a throw propagates to the caller. */
  readonly onUsage?: (record: UsageRecord) => void | Promise<void>;
  /** Called after every finished call, failures and timeouts included, after `onUsage`; a throw propagates too. */
  readonly onCall?: LlmCallHook;
  /** Default time limit of a call, retries included. Default 30 000. */
  readonly timeoutMs?: number;
  /** Retries of a failed provider call inside the time limit. Default: the AI SDK's (2). */
  readonly maxRetries?: number;
  readonly clock?: Clock;
  /** Default: the global tracer named `@softure-ai/llm`. */
  readonly tracer?: Tracer;
}

/** What both calls share. */
interface BaseRequest {
  readonly system?: string;
  readonly prompt: string;
  /** Upper limit of output tokens; a model that stops on it yields `llm.output_truncated`. Default: the provider's. */
  readonly maxOutputTokens?: number;
  /** Overrides the default time limit for this call. */
  readonly timeoutMs?: number;
  /** Overrides the default model for this call. */
  readonly model?: LlmModel;
  /** Passed to `onUsage` and `onCall` as given (e.g. `{ accountId }`); never written to spans. */
  readonly attributes?: Readonly<Record<string, string>>;
  /**
   * Tools the model may call (an AI SDK `ToolSet`: `tool({ ... })` with `execute`, or a provider-defined tool such as
   * a provider's web search). Without them no tools are sent.
   */
  readonly tools?: ToolSet;
  /**
   * Upper limit of model calls (steps), a whole number of 1 or more. Default 1. Above 1 the model may call tools and
   * read their results for `maxSteps - 1` steps; the last step is asked to answer without calling a tool.
   */
  readonly maxSteps?: number;
}

export interface StructuredRequest<T> extends BaseRequest {
  /** The shape of the answer; the output is parsed and validated with it. */
  readonly schema: z.ZodType<T>;
}

export interface TextRequest extends BaseRequest {
  /** Cuts the trimmed answer to at most this many characters, at the last whitespace inside the limit. */
  readonly maxChars?: number;
}

export interface Llm {
  /** A failure is `{ ok: false, error, providerError? }`: `providerError` says why the provider failed the call. */
  generateStructured<T>(request: StructuredRequest<T>): Promise<LlmResult<StructuredResult<T>>>;
  generateText(request: TextRequest): Promise<LlmResult<TextResult>>;
  /**
   * Streams a chat answer through AI SDK `streamText` and returns its result (call `toUIMessageStreamResponse()`).
   * Records the whole answer, every step included, once it ends, fails, times out or is aborted.
   */
  streamChat<TOOLS extends ToolSet = ToolSet>(request: ChatRequest<TOOLS>): ChatStream<TOOLS>;
}

type SdkResult = Awaited<ReturnType<typeof sdkGenerateText>>;

/** The parts of a finished step the records and the span read. */
interface FinishedStep extends TracedStep {
  readonly usage: LanguageModelUsage;
  readonly providerMetadata: unknown;
  readonly response: { readonly modelId: string };
}

/** `providerCostUsd`: the USD the provider reported for an answer, `null` when it reported none. */
type CallOutcome<T> =
  | {
      readonly kind: "answered";
      readonly output: T;
      readonly model: string;
      readonly usage: LlmUsage;
      readonly providerCostUsd: number | null;
    }
  | {
      readonly kind: "failed";
      readonly code: LlmErrorCode;
      readonly model?: string;
      readonly usage?: LlmUsage;
      readonly providerCostUsd?: number | null;
      readonly providerError?: ProviderError;
    }
  | { readonly kind: "timed_out" };

type Settled<T> = { readonly kind: "resolved"; readonly value: T } | { readonly kind: "rejected"; readonly error: unknown };

/** One model call as the two operations describe it to the shared call path. */
interface ModelCall<T> {
  readonly operation: "generateStructured" | "generateText";
  readonly spanName: string;
  readonly request: BaseRequest;
  /** The AI SDK's structured output setting; absent for free text. */
  readonly output?: ReturnType<typeof Output.object>;
  /** Turns a finished answer into the operation's value, or a failure code. */
  readonly readAnswer: (result: SdkResult) => { readonly ok: true; readonly value: T } | { readonly ok: false; readonly code: LlmErrorCode };
}

interface CallSuccess<T> {
  readonly output: T;
  readonly usage: LlmUsage;
  readonly model: string;
  readonly costUsd: number | null;
  readonly costSource: CostSource | null;
}

/** Creates the app's language model access. Invalid options throw a `RangeError` naming the option. */
export function createLlm(options: LlmOptions): Llm {
  assertTimeout(options.timeoutMs, "timeoutMs");
  assertMaxRetries(options.maxRetries);
  assertPricing(options.pricing ?? {});
  const clock = options.clock ?? systemClock;
  const tracer = options.tracer ?? getDefaultTracer();
  const pricing = options.pricing ?? {};

  async function runCall<T>(call: ModelCall<T>): Promise<LlmResult<CallSuccess<T>>> {
    const { request } = call;
    assertTimeout(request.timeoutMs, `${call.operation}: timeoutMs`);
    assertPositiveInteger(request.maxOutputTokens, `${call.operation}: maxOutputTokens`);
    assertPositiveInteger(request.maxSteps, `${call.operation}: maxSteps`);
    const model = request.model ?? options.model;
    const { provider, modelId } = model;
    const span = startCallSpan(tracer, call.spanName, { provider, model: modelId });
    const startedAt = clock.now();

    const finishedSteps: FinishedStep[] = [];
    let outcome: CallOutcome<T>;
    try {
      outcome = await callModel(call, {
        model,
        timeoutMs: request.timeoutMs ?? options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
        maxRetries: options.maxRetries,
        finishedSteps,
      });
    } catch (error) {
      failCallSpan(span, error);
      throw error;
    }
    if (request.tools !== undefined) recordSteps(span, finishedSteps);

    // Measured once, so neither hook's own time counts towards the other's record.
    const durationMs = clock.now().getTime() - startedAt.getTime();
    const attributes = request.attributes ?? {};
    const report = async (ended: {
      readonly outcome: "ok" | LlmErrorCode;
      readonly model: string;
      readonly usage: LlmUsage | null;
      readonly costUsd: number | null;
      readonly costSource: CostSource | null;
      readonly providerError?: ProviderError;
    }): Promise<void> => {
      if (options.onCall === undefined) return;
      await options.onCall({ operation: call.operation, provider, ...ended, startedAt, durationMs, attributes });
    };

    if (outcome.kind === "timed_out") {
      endCallSpan(span, { code: "llm.timeout" });
      await report({ outcome: "llm.timeout", model: modelId, usage: null, costUsd: null, costSource: null });
      return toLlmFailure("llm.timeout", undefined);
    }
    const answeredModel = outcome.model ?? modelId;
    const { costUsd, costSource } = resolveCost({
      pricing,
      model: answeredModel,
      usage: outcome.usage,
      providerCostUsd: outcome.providerCostUsd ?? null,
    });
    const code = outcome.kind === "answered" ? "ok" : outcome.code;
    const providerError = outcome.kind === "failed" ? outcome.providerError : undefined;
    const withProviderError = providerError === undefined ? {} : { providerError };
    endCallSpan(span, { code, model: answeredModel, usage: outcome.usage, costUsd, costSource, ...withProviderError });

    if (outcome.usage !== undefined && options.onUsage !== undefined) {
      await options.onUsage({
        model: answeredModel,
        provider,
        usage: outcome.usage,
        costUsd,
        costSource,
        outcome: code,
        durationMs,
        at: startedAt,
        attributes,
      });
    }
    await report({ outcome: code, model: answeredModel, usage: outcome.usage ?? null, costUsd, costSource, ...withProviderError });

    if (outcome.kind === "failed") return toLlmFailure(outcome.code, providerError);
    return ok({ output: outcome.output, usage: outcome.usage, model: answeredModel, costUsd, costSource });
  }

  async function generateStructured<T>(request: StructuredRequest<T>): Promise<LlmResult<StructuredResult<T>>> {
    return runCall<T>({
      operation: "generateStructured",
      spanName: STRUCTURED_SPAN_NAME,
      request,
      output: Output.object({ schema: request.schema }),
      // The schema above validated the output; the SDK types it from the schema it was given.
      readAnswer: (result) => ({ ok: true, value: result.output as T }),
    });
  }

  async function generateText(request: TextRequest): Promise<LlmResult<TextResult>> {
    assertPositiveInteger(request.maxChars, "generateText: maxChars");
    const result = await runCall({
      operation: "generateText",
      spanName: TEXT_SPAN_NAME,
      request,
      readAnswer: (answer) => {
        const text = answer.text.trim();
        if (text === "") return { ok: false, code: "llm.invalid_output" };
        return { ok: true, value: cutText(text, request.maxChars) };
      },
    });
    if (!result.ok) return result;
    const { output, ...rest } = result.value;
    return ok({ text: output.text, truncated: output.truncated, ...rest });
  }

  function streamChat<TOOLS extends ToolSet = ToolSet>(request: ChatRequest<TOOLS>): ChatStream<TOOLS> {
    assertTimeout(request.timeoutMs, "streamChat: timeoutMs");
    assertPositiveInteger(request.maxOutputTokens, "streamChat: maxOutputTokens");
    return startStreamChat(
      {
        model: options.model,
        timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
        pricing,
        onUsage: options.onUsage,
        onCall: options.onCall,
        clock,
        tracer,
      },
      request,
    );
  }

  return { generateStructured, generateText, streamChat };
}

/** Runs the AI SDK call under a time limit. Rejects only with an error that is not the AI SDK's (a bug). */
async function callModel<T>(
  call: ModelCall<T>,
  settings: {
    readonly model: LlmModel;
    readonly timeoutMs: number;
    readonly maxRetries: number | undefined;
    /** Filled with every step that finished, also when the call fails or times out later. */
    readonly finishedSteps: FinishedStep[];
  },
): Promise<CallOutcome<T>> {
  const { request } = call;
  const { model, timeoutMs, maxRetries, finishedSteps } = settings;
  const maxSteps = request.maxSteps ?? 1;
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<{ readonly kind: "timed_out" }>((resolve) => {
    timer = setTimeout(() => {
      controller.abort(new DOMException(`The model call exceeded ${String(timeoutMs)} ms`, "TimeoutError"));
      resolve({ kind: "timed_out" });
    }, timeoutMs);
  });
  // Settled into a value before the race, so a rejection after the timeout is never unhandled.
  const pending: Promise<Settled<SdkResult>> = sdkGenerateText({
    model,
    ...(call.output === undefined ? {} : { output: call.output }),
    ...(request.system === undefined ? {} : { system: request.system }),
    prompt: request.prompt,
    ...(request.maxOutputTokens === undefined ? {} : { maxOutputTokens: request.maxOutputTokens }),
    abortSignal: controller.signal,
    ...(maxRetries === undefined ? {} : { maxRetries }),
    ...toToolSettings(request.tools, maxSteps),
    onStepEnd: (step) => {
      finishedSteps.push(step);
    },
  }).then(
    (value) => ({ kind: "resolved", value }),
    (error: unknown) => ({ kind: "rejected", error }),
  );

  let settled: Settled<SdkResult> | { readonly kind: "timed_out" };
  try {
    settled = await Promise.race([pending, timedOut]);
  } finally {
    clearTimeout(timer);
  }

  if (settled.kind === "timed_out" || controller.signal.aborted) return withFinishedSteps({ kind: "timed_out" }, finishedSteps);
  if (settled.kind === "rejected") return withFinishedSteps(classifyFailure(settled.error), finishedSteps);

  const answer = settled.value;
  const answeredModel = answer.response.modelId;
  const usage = toLlmUsage(answer.totalUsage);
  const providerCostUsd = sumProviderCost(answer.steps);
  const answered = { model: answeredModel, usage, providerCostUsd };
  if (answer.finishReason === "length") return { kind: "failed", code: "llm.output_truncated", ...answered };
  // The last step called a tool instead of answering, so there is no output to read.
  if (answer.finishReason === "tool-calls") return { kind: "failed", code: "llm.invalid_output", ...answered };
  const read = call.readAnswer(answer);
  if (!read.ok) return { kind: "failed", code: read.code, ...answered };
  return { kind: "answered", output: read.value, ...answered };
}

/** The AI SDK settings for the request's tools: none without tools; the last of several steps may not call one. */
function toToolSettings(tools: ToolSet | undefined, maxSteps: number) {
  if (tools === undefined) return {};
  const lastStepIndex = maxSteps - 1;
  return {
    tools,
    stopWhen: isStepCount(maxSteps),
    ...(maxSteps > 1
      ? { prepareStep: ({ stepNumber }: { stepNumber: number }) => (stepNumber === lastStepIndex ? { toolChoice: "none" as const } : undefined) }
      : {}),
  };
}

/**
 * A timeout or provider failure after steps finished keeps their model, usage and provider cost, so the tokens spent
 * before it are recorded; a timeout becomes a failure with `llm.timeout`. A failure that already has its usage (an
 * answer the SDK rejected) takes only the provider cost from the steps.
 */
function withFinishedSteps<T>(outcome: CallOutcome<T>, steps: readonly FinishedStep[]): CallOutcome<T> {
  if (outcome.kind === "answered" || steps.length === 0) return outcome;
  if (outcome.kind === "failed" && outcome.usage !== undefined) {
    // A NoObjectGeneratedError carries usage but no provider metadata; the finished steps carry the billed cost.
    return outcome.providerCostUsd === undefined || outcome.providerCostUsd === null
      ? { ...outcome, providerCostUsd: sumProviderCost(steps) }
      : outcome;
  }
  const code = outcome.kind === "timed_out" ? "llm.timeout" : outcome.code;
  return {
    kind: "failed",
    code,
    ...(outcome.kind === "failed" && outcome.providerError !== undefined ? { providerError: outcome.providerError } : {}),
    model: steps.at(-1)?.response.modelId,
    usage: sumUsage(steps.map((step) => step.usage)) ?? undefined,
    providerCostUsd: sumProviderCost(steps),
  };
}

function classifyFailure(error: unknown): CallOutcome<never> {
  if (NoObjectGeneratedError.isInstance(error)) {
    const code = error.finishReason === "length" ? "llm.output_truncated" : "llm.invalid_output";
    return { kind: "failed", code, model: error.response?.modelId, usage: toLlmUsage(error.usage) };
  }
  // The last allowed step called a tool although it was asked to answer.
  if (ToolChoiceViolationError.isInstance(error)) return { kind: "failed", code: "llm.invalid_output" };
  if (error instanceof DOMException && error.name === "TimeoutError") return { kind: "timed_out" };
  if (AISDKError.isInstance(error)) {
    const providerError = readProviderError(error);
    return { kind: "failed", code: "llm.unavailable", ...(providerError === null ? {} : { providerError }) };
  }
  throw error;
}

/** Cuts `text` to at most `maxChars` characters (code points), at the last whitespace when there is one. */
function cutText(text: string, maxChars: number | undefined): { readonly text: string; readonly truncated: boolean } {
  const chars = Array.from(text);
  if (maxChars === undefined || chars.length <= maxChars) return { text, truncated: false };
  const head = chars.slice(0, maxChars).join("");
  if (/\s/.test(chars[maxChars] ?? "")) return { text: head.trimEnd(), truncated: true };
  const lastSpace = head.search(/\s\S*$/);
  return { text: lastSpace > 0 ? head.slice(0, lastSpace).trimEnd() : head, truncated: true };
}

function assertTimeout(value: number | undefined, name: string): void {
  if (value === undefined) return;
  if (!Number.isFinite(value) || value <= 0) throw new RangeError(`createLlm: ${name} must be a positive number of milliseconds`);
}

function assertMaxRetries(value: number | undefined): void {
  if (value === undefined) return;
  if (!Number.isInteger(value) || value < 0) throw new RangeError("createLlm: maxRetries must be a whole number of 0 or more");
}

function assertPricing(pricing: ModelPricing): void {
  for (const [model, price] of Object.entries(pricing)) {
    const values = [price.inputPerMillion, price.outputPerMillion, price.cachedInputPerMillion ?? 0];
    if (values.some((value) => !Number.isFinite(value) || value < 0)) {
      throw new RangeError(`createLlm: pricing["${model}"] must hold prices of 0 or more`);
    }
  }
}

function assertPositiveInteger(value: number | undefined, name: string): void {
  if (value === undefined) return;
  if (!Number.isInteger(value) || value <= 0) throw new RangeError(`createLlm: ${name} must be a whole number of 1 or more`);
}
