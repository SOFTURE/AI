# Research: llm-provider-error

- `foundation/llm/src/create-llm.ts` `classifyFailure`: `AISDKError.isInstance(error)` → `{ kind: "failed", code:
  "llm.unavailable" }`; the error is dropped. `embeddings.ts` `callEmbeddings` does the same; `stream-chat.ts` settles
  `llm.unavailable` from `onEnd` (finishReason `error`) or `onError` (has `event.error`).
- AI SDK 7.1: `APICallError` has `statusCode?`, `isRetryable`, `responseBody?` (raw text), `message`, `data?`
  (parsed error). With retries the SDK throws `RetryError` (`lastError`, `errors`) once retries are exhausted; a
  non-retryable error on the first try is rethrown as is, and `maxRetries: 0` rethrows the first error.
- OpenRouter's error body: `{"error":{"message":"Provider returned error","code":400,"metadata":{"raw":"<upstream
  body as a string>","provider_name":"Anthropic"}}}`. Anthropic's raw body: `{"type":"error","error":{"type":
  "invalid_request_error","message":"Your credit balance is too low ..."}}`. The OpenRouter provider sets
  `APICallError.message` to `error.message` only, so the upstream reason lives only in `responseBody`.
- `Err<E>` in `@softure-ai/core` is `{ ok: false, error: E }`; an object with an extra field stays assignable.
- `fakeModel` `unavailable` throws a 503 `APICallError` with `isRetryable: false` (no SDK backoff in tests);
  `fakeChatModel` likewise; `fakeEmbeddingModel` `unavailable` throws a 503.
- Tests live in `foundation/llm/tests/*.test.ts` and import from `../src/...`.
