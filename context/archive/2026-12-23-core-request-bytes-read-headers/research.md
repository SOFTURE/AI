# Research: core-request-bytes-read-headers

## Findings
- `requestJson` (`foundation/core/src/http-json.ts`) calls `assertHeaderNames(options.readHeaders)` first, reads the
  allow-listed headers right after `fetch` answers (`readResponseHeaders`), and adds them to every failure built from
  the response (`withHeaders`) and to the value as `{ body, headers }`. The three helpers are module-private; the
  `RangeError` message names `requestJson`.
- `requestBytes` (`http-bytes.ts`) and `requestText` (`http-text.ts`) build failures in three places once a response
  exists: `responseFailure` for a non-2xx status, and `readCappedBody`'s `core.http_too_large` and
  `core.http_unreachable` (body broke off). The network failure before a response has no headers.
- `HttpBytesFailure` = `HttpJsonFailure` (already has optional `headers`) | `core.http_too_large` with `status`; the
  latter needs an optional `headers` too.
- Callers in the repository: `modules/alerts` (no headers needed), `modules/connections` `downloadWithConnection`
  (passes `RequestBytesOptions` through; its result type names `HttpBytesAnswer`). Neither changes shape.
- Tests: `foundation/core/tests/http-bytes-824.test.ts`, `http-text-828.test.ts` with a fake fetch.

## Options
1. Overloads keyed on `readHeaders` like `requestJson` (chosen): typed `headers` keys, today's shapes unchanged.
2. Always return headers: breaks the shape for every caller.
