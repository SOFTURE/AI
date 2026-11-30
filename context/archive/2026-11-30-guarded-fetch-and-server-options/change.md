---
change_id: guarded-fetch-and-server-options
title: "security: createGuardedFetch; mcp-access: server options per identity"
status: archived
roadmap_item: null
issue: null
branch: claude/project-thread-345xxk
created: 2026-11-30
updated: 2026-11-30
archived_at: 2026-11-30
---

## Intent
Two gaps an adopting app worked around with its own copies, found by its code review:
1. `createMcpServerFactory` takes `serverOptions` only as a constant, so an app whose `initialize` instructions carry
   the account's own text copies the whole factory (measurement, `toolListVersion`, strict input).
2. `@softure-ai/security` guards outbound requests that return a status or a page, but a client library that signs
   its own requests and reads the body (an S3 client against an endpoint a user typed) needs a guarded `fetch`. The
   app wrote a resolve-then-fetch wrapper, which on Node leaves a DNS rebinding window between check and connection.

## Context
mcp-access 0.7.10, security 0.2.12. Both must work on Node (VPS) and Cloudflare Workers (docs/07-runtime-providers.md).

## Scope
- mcp-access: `serverOptions` may be `(identity) => McpServerOptions | Promise<McpServerOptions>`; backwards compatible.
- security: `createGuardedFetch(options?, seam?): FetchFunction` with the caller's headers and body, the response body
  streamed, redirects returned, the address pinned in the socket's lookup on Node; `findHostReach`; `GuardedFetchError`
  exported.
- Tests (red first), README, CHANGELOG `Unreleased`. Out of scope: the adopting app's switch (its own repository).

## Decisions (auto)
- Recorded in `plan.md`.

## Notes
- No issue: the owner's standing order is to fix generic gaps in these packages directly from the session that meets
  them.
- frame skipped: both gaps and their shape are named by the review; nothing to reframe.

## Done
mcp-access: `serverOptions` may be a function of the identity (type `McpServerOptionsReader`), run for served servers
only, never for the measurement. security: `createGuardedFetch` (pinned lookup on keep-alive agents on Node, check
before the runtime's `fetch` on Workers, `https:`/443 by default, `GuardedFetchError` codes), `findHostReach`,
`GuardedFetchError` exported. Ships in mcp-access 0.7.11 and security 0.2.13.
