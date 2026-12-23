// Error codes and the shapes an app reads back from @softure-ai/llm. No copy: the app translates codes itself.
import type { Err, Ok } from "@softure-ai/core";

/** Every expected failure of a call, as a stable code. */
export const LLM_ERROR_CODES = ["llm.unavailable", "llm.invalid_output", "llm.output_truncated", "llm.timeout"] as const;

/**
 * - `llm.unavailable`: the provider failed (HTTP error, network, missing key, retries exhausted);
 * - `llm.invalid_output`: the model answered, but not with JSON matching the schema (or, for text, with nothing; for
 *   embeddings, with vectors of another length or count);
 * - `llm.output_truncated`: the model stopped on the output token limit before finishing its answer;
 * - `llm.timeout`: no answer within `timeoutMs`.
 */
export type LlmErrorCode = (typeof LLM_ERROR_CODES)[number];

/**
 * How a call ended, as `onUsage` and `onCall` see it: `"ok"`, an error code, or `llm.aborted` when the caller aborted
 * a `streamChat` (the user pressed Stop). The calls that return a `Result` never end `llm.aborted`.
 */
export type LlmOutcome = "ok" | LlmErrorCode | "llm.aborted";

/**
 * Why the provider failed a call that ended `llm.unavailable`, as far as the AI SDK error tells: never the request, the
 * prompt or the answer.
 */
export interface ProviderError {
  /** The HTTP status the provider answered with; `null` without one (the network, a missing key). */
  readonly statusCode: number | null;
  /**
   * `true` when the provider may answer a repeated call (a network failure, 408, 429, 5xx), `false` for a refusal
   * that a retry cannot fix (a bad request, auth, billing).
   */
  readonly retryable: boolean;
  /** The provider's error message (with the upstream provider's, behind OpenRouter), one line, at most 300 characters. */
  readonly message: string;
}

/**
 * A failed call: the code, plus `providerError` when the provider failed it (`llm.unavailable`) and said why. The
 * property is not enumerable, so the result passed on as it is (to a client, a log serialiser, `toEqual`) stays
 * `{ ok: false, error }`; read it where the call is made (a job's retry decision, an alert, a log line).
 */
export interface LlmFailure extends Err<LlmErrorCode> {
  readonly providerError?: ProviderError;
}

/** What `generateStructured`, `generateText` and `embedTexts` return; assignable to `Result<T, LlmErrorCode>`. */
export type LlmResult<T> = Ok<T> | LlmFailure;

/** Token counts of one call; `0` where the provider reported nothing. */
export interface LlmUsage {
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly totalTokens: number;
  /** Input tokens read from the provider's prompt cache (a part of `inputTokens`). */
  readonly cachedInputTokens: number;
  /** Output tokens spent on reasoning (a part of `outputTokens`). */
  readonly reasoningTokens: number;
}

/** Prices of one model in USD per million tokens. */
export interface ModelPrice {
  readonly inputPerMillion: number;
  readonly outputPerMillion: number;
  /** Price of cached input tokens; without it they cost `inputPerMillion`. */
  readonly cachedInputPerMillion?: number;
}

/** Model id (as the provider reports it) → price. */
export type ModelPricing = Readonly<Record<string, ModelPrice>>;

/**
 * Where `costUsd` came from: `provider` is the USD the provider reported it billed (OpenRouter's
 * `providerMetadata.openrouter.usage.cost`), `price_table` is the app's `pricing` applied to the token counts.
 */
export type CostSource = "provider" | "price_table";

/** What `onUsage` receives after every call that reached the model and reported usage. */
export interface UsageRecord {
  /** The model id the provider answered with. */
  readonly model: string;
  readonly provider: string;
  readonly usage: LlmUsage;
  /** The provider's billed cost when it reported one, else the price table's; `null` when neither has a figure. */
  readonly costUsd: number | null;
  /** `null` exactly when `costUsd` is `null`. */
  readonly costSource: CostSource | null;
  readonly outcome: LlmOutcome;
  readonly durationMs: number;
  readonly at: Date;
  /** The call's `attributes`, e.g. `{ accountId }`. */
  readonly attributes: Readonly<Record<string, string>>;
}

/** What `onCall` receives after every finished call, failures included. */
export interface LlmCallRecord {
  readonly operation: "generateStructured" | "generateText" | "streamChat" | "embedTexts";
  /** The model id the provider answered with, else (no answer: `llm.unavailable`, `llm.timeout`) the requested one. */
  readonly model: string;
  readonly provider: string;
  readonly outcome: LlmOutcome;
  /** `null` when the call ended without the provider reporting usage. */
  readonly usage: LlmUsage | null;
  readonly costUsd: number | null;
  readonly costSource: CostSource | null;
  readonly startedAt: Date;
  /** From the start of the call to its end, retries included. */
  readonly durationMs: number;
  /** The call's `attributes`, e.g. `{ accountId }`. */
  readonly attributes: Readonly<Record<string, string>>;
  /** Present when the call ended `llm.unavailable` and the provider's error said why. */
  readonly providerError?: ProviderError;
}

/** The `onCall` hook. */
export type LlmCallHook = (record: LlmCallRecord) => void | Promise<void>;

/** The value of a successful `generateStructured`. */
export interface StructuredResult<T> {
  readonly output: T;
  readonly usage: LlmUsage;
  readonly model: string;
  readonly costUsd: number | null;
  readonly costSource: CostSource | null;
}

/** The value of a successful `generateText`. */
export interface TextResult {
  /** The answer without surrounding whitespace, cut to `maxChars` when given. */
  readonly text: string;
  /** `true` when `maxChars` cut the answer. */
  readonly truncated: boolean;
  readonly usage: LlmUsage;
  readonly model: string;
  readonly costUsd: number | null;
  readonly costSource: CostSource | null;
}
