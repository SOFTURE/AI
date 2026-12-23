---
change_id: core-request-bytes-read-headers
title: "core: requestBytes and requestText read response headers (readHeaders, issue #1965)"
status: archived
roadmap_item: null
issue: 1965
branch: claude/project-thread-mebp71
created: 2026-12-23
updated: 2026-12-23
archived_at: 2026-12-23
---

## Intent
A caller that downloads a file with `requestBytes` (or reads a page with `requestText`) can read named response
headers, on success and on a failure that had a response, exactly as `requestJson` allows with `readHeaders`. A 403
that is a rate limit (`x-ratelimit-remaining: 0`, `x-ratelimit-reset`) can then be told apart from a lost permission,
and `ETag` or `Content-Disposition` of a download are no longer lost.

## Context
- Issue #1965 (labels: enhancement, pkg: core). `foundation/core/src/http-bytes.ts` answers `{ bytes, contentType }`;
  failures come from `responseFailure` (status, and `retryAfterSeconds` for 429 and 5xx only).
- `requestJson` already has `readHeaders` (#652, #658) with `assertHeaderNames`, `readResponseHeaders`, `withHeaders`.
- An adopting app wraps `fetch` to remember the last response's headers, which breaks under concurrent calls.

## Scope
- `requestBytes` and `requestText` take `readHeaders`: names validated before anything is sent; the answer gains
  `headers`; a failure that had a response (non-2xx, `core.http_too_large`, a body that broke off) carries `headers`.
- Without `readHeaders` every shape stays as it is.
- Tests, README, CHANGELOG under `## Unreleased` (the coordinator releases the batch).
- Out of scope: passing the option through `connections`' `downloadWithConnection` (needs this core release first).

## Decisions (auto)
- `requestText` takes the option in the same change: it shares the helpers and has the same gap (the issue suggests it).
- `connections` pass-through left for a follow-up: its dependency on core must move to the released version first.
- No version bump here: the coordinator releases this batch together with #1964 (also core).
- `ok(null)` of `requestText`'s `notFoundAsNull` stays `null` (no headers), so its shape does not change.

## Notes
- frame skipped: the issue names the gap, the API to copy and the acceptance tests.
