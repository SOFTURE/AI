# Plan review: llm-provider-error

Verdict: approve. The change is additive: the code stays `llm.unavailable`, the new field is optional on the result
and the record, and the result type stays assignable to `Result`, so no app code breaks. Reading only the error's
status, retry flag and the provider's error message (never `requestBodyValues`) keeps the prompt out; the 300
character cap bounds what a provider could echo. Unwrapping `RetryError` matters, since a 5xx after retries is the
common outage shape. Tests drive real AI SDK paths through the fakes with `maxRetries: 0`, so no backoff slows them.
