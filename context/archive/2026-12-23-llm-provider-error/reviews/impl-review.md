# Implementation review: llm-provider-error

Verdict: approve.

- Acceptance of #2002: a 400 with OpenRouter's body gives status 400, `retryable: false` and the upstream credit
  message on the result, the `onCall` record and the span; a 503 with `retryable: true` stays retryable; the prompt
  appears in none of them (the request body is never read, the test sets the prompt into `requestBodyValues`).
- Compatibility: the code stays `llm.unavailable`; `providerError` is optional on the record and non-enumerable on the
  result, so every existing `toEqual({ ok: false, error })` (llm's own tests, `drafts`, which passes the result on)
  keeps passing unchanged, and a result returned to a client carries no provider text. Found while running the
  dependents: `drafts` returns the llm failure as is, which is the reason for the non-enumerable choice (recorded in
  change.md).
- `RetryError` is unwrapped to its last error (covered by a unit test and by the real `openAiCompatibleEmbeddingModel`
  503 retry path). Other AI SDK errors give their message with `statusCode: null`.
- `streamChat` reads the error from its `onError` event; a chat that ends through `onEnd` with finish reason `error`
  (mid-stream provider error part) has no error object there and records no `providerError`. Acceptable for this
  issue; the README names `onCall` records generally.
- Message: whitespace collapsed, capped at 300 characters with an ellipsis.
