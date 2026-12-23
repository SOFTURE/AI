// The provider failure the fakes throw for `{ kind: "unavailable" }`.
import { APICallError } from "ai";

/** How a fake provider fails: HTTP 503, not retried, by default. */
export interface FakeFailure {
  /** The HTTP status. Default 503. */
  readonly statusCode?: number;
  /** Whether the AI SDK may retry the call. Default `false`, so tests never wait for its backoff. */
  readonly retryable?: boolean;
  /** The provider's response body, e.g. OpenRouter's `{"error":{"message":...,"metadata":{"raw":...}}}`. */
  readonly responseBody?: string;
}

export function toFakeApiCallError(message: string, failure: FakeFailure): APICallError {
  return new APICallError({
    message,
    url: "https://fake-model.invalid/v1",
    requestBodyValues: {},
    statusCode: failure.statusCode ?? 503,
    isRetryable: failure.retryable ?? false,
    ...(failure.responseBody === undefined ? {} : { responseBody: failure.responseBody }),
  });
}
