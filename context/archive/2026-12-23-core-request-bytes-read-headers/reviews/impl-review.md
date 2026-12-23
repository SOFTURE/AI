# Implementation review: core-request-bytes-read-headers

Verdict: approve.

- The three helpers moved from private to exported in `http-json.ts` without behaviour change; `requestJson`'s
  message still names `requestJson`, and the index does not re-export them.
- `requestBytes` and `requestText` validate names first (before `maxBytes` and the request body), read the headers
  once right after the response, and add them to every failure built from it: the status failure,
  `core.http_too_large` and the broken body. The network failure has no response and no headers.
- Overloads: calls without `readHeaders` resolve to the old signatures, so `connections`' `downloadWithConnection`
  (which passes `requestBytes` as a function) and `alerts` compile unchanged; `npm run typecheck` green.
- `ok(null)` of `notFoundAsNull` keeps its shape. The existing test files are untouched and pass.
- Tests: `foundation/core/tests/http-read-headers-1965.test.ts`, 12 tests, red before the change (9 failed).
