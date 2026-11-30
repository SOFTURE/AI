# Plan: guarded-fetch-and-server-options

## Approach
- mcp-access: `serverOptions?: McpServerOptions | McpServerOptionsReader`. A function is called per served server in
  parallel with the version; the measurement gets only fixed options. Exported type `McpServerOptionsReader`.
- security: `src/server/guarded-fetch.ts` with `createGuardedFetch` and `findHostReach`. Node: one keep-alive
  `http`/`https` agent per fetch, both with the guarded lookup (also passed on each request for a seam transport); the
  body read through `Request` (every `BodyInit`), the response a `Response` over `Readable.toWeb`. Workers: the host
  checked before the runtime's `fetch` with `redirect: "manual"`, a public host remembered for `rememberPublicHostMs`
  (default 60 s), `knownPublicHosts` seeded. Errors: `GuardedFetchError` with `cause`; an abort keeps its reason.

## Phases
### Phase 1: server options per identity (TDD)
- Tests first: `modules/mcp-access/tests/server-options-reader.test.ts` (instructions per identity, never read for the
  measurement, version equal to fixed options, a rejection fails the server, fixed options unchanged).
- Done when: `npx vitest run modules/mcp-access`, typecheck, lint and the language gate pass.
### Phase 2: guarded fetch (TDD)
- Tests first: `modules/security/tests/guarded-fetch.test.ts` against a loopback server (headers, body, redirect,
  204, one lookup per connection with reuse, blocked and unresolved hosts, abort reason) and a recorded fetch
  (Workers path, refusals, remembering, failure wrapping), plus `findHostReach`.
- Done when: `npx vitest run modules/security tests/repo/workers-entries.test.ts`, typecheck, lint pass.

## Decisions (auto)
- Patch releases (mcp-access 0.7.11, security 0.2.13): additive, and inside dependents' `^0.7`/`^0.2` ranges.
- `https:` only and port 443 by default; `allowHttp` for a self-hosted endpoint the app explicitly allows.
- A host that does not resolve is `security.outbound_failed` (a DNS failure), not `blocked`, on both paths.
- No timeout of its own: the caller's `init.signal` bounds the request, as core's request helpers already do.

## Progress
- [x] Phase 1: server options per identity (red first: 3 of 4 new tests failed without the change; after:
  `npx vitest run modules/mcp-access` 574 passed; typecheck, ESLint zero warnings, language gate passed)
- [x] Phase 2: guarded fetch (new export, so the file failed to import before; after: `npx vitest run modules/security`
  all passed with 22 new tests, `tests/repo/workers-entries.test.ts` passed; typecheck, ESLint, language gate passed.
  `tests/repo/deploy-workflows.test.ts` fails in this container without `ssh-keygen`, on master too)
