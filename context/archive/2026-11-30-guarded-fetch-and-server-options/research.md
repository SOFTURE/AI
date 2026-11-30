# Research: guarded-fetch-and-server-options

## Findings
- `modules/mcp-access/src/server/server-factory.ts`: `serverOptions?: McpServerOptions` goes to the served
  `McpServer` and to `listRecordedTools` (the measurement). `tools/list` does not depend on `instructions`, so the
  measurement needs no per-account options.
- The adopting app's copy builds instructions from a per-account read and otherwise repeats the factory: measure once
  (dropping a failed measurement), `toolListVersion`, `withStrictToolInput`, `title`.
- `modules/security/src/server/guarded-request.ts`: `checkGuardedUrl`, `guardLookup` (answers both lookup shapes),
  `isWorkersRuntime`, `BlockedAddressError`, `resolveWithDns`; pinned requests use `agent: false` because the global
  agent's pooled sockets skip the lookup. An agent built with the guarded `lookup` pools only checked sockets.
- `guarded-get.ts` has an internal `GuardedFetchError` with a `code`; exporting it gives callers one error type.
- `FetchFunction` (core `http-json.ts`) is `(input: string | URL, init: RequestInit) => Promise<Response>`;
  `requestBytes` passes `AbortSignal.timeout` in `init.signal`, so the fetch must honour the signal and keep its reason.
- Workers: `node:http` refuses `lookup`, so the check runs before the runtime's `fetch`; `node:stream`, `node:http(s)`
  and `node:net` are allowed in Workers entries (`tests/repo/workers-entries.ts`). `Agent` is built lazily on Node only.
- The adopting app's wrapper remembers a host found public and accepts hosts its connect step has just checked.

## Options
1. A new guarded fetch on the pinned path (Node) and the check-first path (Workers), reusing the existing pieces.
2. Extend `fetchGuardedPage` to arbitrary methods and headers: it buffers the body and follows redirects, the opposite
   of what a signing client needs.

Recommendation: option 1.
