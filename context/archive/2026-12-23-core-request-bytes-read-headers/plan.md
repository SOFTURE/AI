# Plan: core-request-bytes-read-headers

## Approach
One phase, tests first: new tests for `readHeaders` on `requestBytes` and `requestText` (success, 403 with rate-limit
headers, 429, too large, body broke off, invalid name throws before fetch, no headers on a network failure), then the
shared helpers exported from `http-json.ts` and the overloads in both functions.

## Phases
### Phase 1: readHeaders for requestBytes and requestText
- Tests first: `foundation/core/tests/http-read-headers-1965.test.ts` (fails before the change: no `headers`).
- `http-json.ts`: export `assertHeaderNames(caller, names)`, `readResponseHeaders`, `withHeaders` (internal helpers,
  not re-exported from the package index).
- `http-bytes.ts`: `HttpBytesFailure`'s too-large variant gains optional `headers`; overloads with `const H`; answer
  `HttpBytesAnswer & { headers }` (`HttpBytesHeadersAnswer<H>`), failures with headers.
- `http-text.ts`: the same (`HttpTextHeadersAnswer<H>`), `ok(null)` unchanged.
- README (both sections), CHANGELOG `## Unreleased`.
- Done when: core tests, typecheck and lint pass; existing tests unchanged.

## Progress
- [x] Phase 1: readHeaders for requestBytes and requestText (4b2d58f; red first: 9 of 12 new tests failed; after:
  `npx vitest run foundation/core modules/connections modules/alerts` 916 passed, 4 skipped; `npm run typecheck` green)
