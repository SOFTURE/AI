# Plan: llm-provider-error

## Approach
One phase, red tests first.

## Phases
### Phase 1: provider error on failures
- Tests first (`foundation/llm/tests/provider-error-2002.test.ts`): a `fakeModel` 400 with an OpenRouter body
  (upstream credit message) yields `{ ok: false, error: "llm.unavailable", providerError: { statusCode: 400,
  retryable: false, message } }` from `generateText` and `generateStructured`, the same on the `onCall` record and on
  the span; a 503 with `retryable: true` and `maxRetries: 0` keeps `retryable: true`; a `RetryError` wrapping a 503
  reads the last error; the prompt and a body field holding the prompt never appear; the message is capped at 300
  characters on one line; `embedTexts` and `streamChat` records carry it; `llm.timeout` has none.
- `src/provider-error.ts`: `readProviderError(error)`.
- `contract.ts`: `ProviderError`, `LlmFailure`, `LlmResult<T>`; `LlmCallRecord.providerError?`.
- `create-llm.ts`, `embeddings.ts`, `stream-chat.ts`, `tracing.ts`: carry it to the result, the record and the span.
- Fakes: `statusCode`, `retryable`, `responseBody` on `unavailable`.
- README tables, CHANGELOG `## Unreleased`; export the new types.
- Done when: `npx vitest run foundation/llm`, `npm run typecheck`, `npm run lint` pass.

## Progress
- [x] Phase 1: provider error on failures (f94f475; red first: `provider-error-2002.test.ts` failed to import `../src/provider-error.js`; after: `npx vitest run foundation/llm modules/drafts` 203 passed, `npx vitest run tests/repo` 1068 passed, `npm run typecheck`, ESLint on foundation/llm and `lint:language` green, `tsc -p foundation/llm/tsconfig.build.json` green)
