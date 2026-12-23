// Reads why a provider refused or failed a call from an AI SDK error, without the request, the prompt or the answer.
import { AISDKError, APICallError, RetryError } from "ai";
import type { LlmErrorCode, LlmFailure, ProviderError } from "./contract.js";

const MAX_MESSAGE_LENGTH = 300;

/**
 * The status, retryability and provider message of an AI SDK error, or `null` for an error that is not the AI SDK's.
 * Exhausted retries are read from their last error. The message comes from the provider's error body (OpenRouter's
 * `error.message` plus the upstream provider's error in `metadata.raw`), else the error's own message; it is one line
 * of at most 300 characters. The request body is never read.
 */
export function readProviderError(error: unknown): ProviderError | null {
  const cause = RetryError.isInstance(error) && error.lastError !== undefined ? error.lastError : error;
  if (APICallError.isInstance(cause)) {
    return {
      statusCode: cause.statusCode ?? null,
      retryable: cause.isRetryable,
      message: toOneLine(readBodyMessage(cause.responseBody) ?? cause.message),
    };
  }
  if (AISDKError.isInstance(cause)) return { statusCode: null, retryable: false, message: toOneLine(cause.message) };
  return null;
}

/**
 * The failed result of a call. `providerError` is set non-enumerable: the caller reads it, but a result passed on as it
 * is (returned from a server action, serialised, compared with `toEqual`) stays `{ ok: false, error }`, so the
 * provider's message never reaches a browser by accident.
 */
export function toLlmFailure(code: LlmErrorCode, providerError: ProviderError | undefined): LlmFailure {
  const failure = { ok: false as const, error: code };
  if (providerError !== undefined) Object.defineProperty(failure, "providerError", { value: providerError, enumerable: false });
  return failure;
}

/** `error.message` of a JSON error body, followed by the upstream provider's error when OpenRouter passed one on. */
function readBodyMessage(body: string | undefined): string | null {
  const parsed = parseJson(body);
  const message = readString(parsed, ["error", "message"]);
  if (message === null) return null;
  const raw = readString(parsed, ["error", "metadata", "raw"]);
  if (raw === null) return message;
  const providerName = readString(parsed, ["error", "metadata", "provider_name"]);
  const source = providerName === null ? message : `${message} (${providerName})`;
  return `${source}: ${readUpstreamMessage(raw)}`;
}

/** The upstream body's `error.type: error.message` (or `message`), else the raw text itself. */
function readUpstreamMessage(raw: string): string {
  const parsed = parseJson(raw);
  const message = readString(parsed, ["error", "message"]) ?? readString(parsed, ["message"]);
  if (message === null) return raw;
  const type = readString(parsed, ["error", "type"]);
  return type === null ? message : `${type}: ${message}`;
}

function parseJson(text: string | undefined): unknown {
  if (text === undefined) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

function readString(value: unknown, path: readonly string[]): string | null {
  let current = value;
  for (const key of path) {
    if (typeof current !== "object" || current === null) return null;
    current = (current as Record<string, unknown>)[key];
  }
  return typeof current === "string" && current.trim() !== "" ? current : null;
}

function toOneLine(text: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length <= MAX_MESSAGE_LENGTH ? line : `${line.slice(0, MAX_MESSAGE_LENGTH - 1)}…`;
}
