---
change_id: mcp-access-client-id-control-chars
title: "mcp-access: findOAuthClient treats a client_id with control characters as unknown (issue #1970)"
status: archived
roadmap_item: null
issue: 1970
branch: claude/project-thread-dgfaef
created: 2026-12-23
updated: 2026-12-23
archived_at: 2026-12-23
---

## Intent
A malformed `client_id` gets the ordinary unknown-client refusal from `/authorize` and `/token`, never a server error
and an error-level log line. `findOAuthClient` returns `null` before the lookup when the id holds a control character.

## Context
- Issue #1970 (labels: `security`, `pkg: mcp-access`), `@softure-ai/mcp-access` 0.7.14.
- `modules/mcp-access/src/server/oauth.ts`: `findOAuthClient` checks only empty and over 255 characters before the
  `SELECT`. Both `validateAuthorizationRequest` and the token handler call it with the raw request value.

## Scope
- The guard in `findOAuthClient`, a PGlite unit test and an HTTP test that fail without it, CHANGELOG entry.
- Out of scope: the release (the coordinator batches it).

## Decisions (auto)
- Reject every Unicode `Cc` character (C0, DEL, C1), the class `cleanClientName` already strips from client names.
  Issued ids are `sftmc_` plus base64url, so no real id is refused.
- No guard for authorization codes, refresh tokens or client secrets: they are hashed before any query, so a raw
  request string never reaches a text column there. The rate-limit key uses the stored client id, not the raw one.

## Notes
- frame skipped: the issue names the defect and the fix.

## Done
- `findOAuthClient` returns null for a client id with a control character; `/authorize` and `/token` answer
  unknown client. Rides the next mcp-access release (patch).
