---
change_id: llm-provider-error
title: "llm: llm.unavailable carries the provider's status, retryability and message (issue #2002)"
status: archived
roadmap_item: null
issue: 2002
branch: claude/project-thread-8gyuhc
created: 2026-12-23
updated: 2026-12-23
archived_at: 2026-12-23
---

## Intent
An app whose model calls fail with `llm.unavailable` can tell a provider outage (5xx, retried) from a permanent
refusal (4xx: bad request, auth, billing) from the failed result, the `onCall` record and the span, without
reproducing the request by hand.

## Context
- Issue #2002 (labels `enhancement`, `pkg: llm`). `classifyFailure` in `create-llm.ts` maps every `AISDKError` to
  `llm.unavailable` and drops the error; `embeddings.ts` and `stream-chat.ts` do the same.
- In an adopting app every call failed in ~270 ms; OpenRouter had answered 400 with the upstream provider's
  "credit balance is too low" message, which no log, span or record showed.

## Scope
- `ProviderError` `{ statusCode, retryable, message }` read from the AI SDK error (`APICallError`, also inside a
  `RetryError`; another AI SDK error gives its own message with no status). The message is the provider's error
  message (OpenRouter's `error.message` plus the upstream `metadata.raw` error), one line, at most 300 characters.
  Never the request body, the prompt or the answer.
- The failed result of `generateStructured`, `generateText` and `embedTexts` carries `providerError` next to
  `error: "llm.unavailable"`; `LlmCallRecord.providerError` for all four operations (`streamChat` from its error
  event); span attributes `softure.llm.provider.status_code`, `softure.llm.provider.retryable`,
  `softure.llm.provider.message`.
- `fakeModel` / `fakeChatModel` `{ kind: "unavailable" }` accept `statusCode`, `retryable` and `responseBody`.
- README error table and `onCall` table; CHANGELOG `## Unreleased`. No version bump here (release rules).

## Decisions (auto)
- `providerError` on the failed result is a non-enumerable property: `drafts` (and adopting apps) return an llm
  failure as is, also to a client; an enumerable field would change its equality and send the provider's text to
  the browser.
- No new `llm.rejected` code: adding a member to `LlmErrorCode` breaks every exhaustive `switch` in an app, and
  `providerError.retryable` already tells a caller not to retry. The issue marks the split optional.
- The field is optional (`providerError?`) on the result and the record, so app code that builds an
  `LlmCallRecord` or an `Err` (tests, fakes) keeps compiling; the result type stays assignable to `Result`.

## Notes
- frame skipped: the issue names the gap, the cause and the proposal.
