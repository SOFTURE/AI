---
change_id: connections-mailing-user-agent
title: "connections, mailing: a default User-Agent on GitHub, OAuth and Resend calls (issue #1964)"
status: archived
roadmap_item: null
issue: 1964
branch: claude/project-thread-i2et31
created: 2026-12-23
updated: 2026-12-23
archived_at: 2026-12-23
---

## Intent
Every outbound call that `@softure-ai/connections` and `@softure-ai/mailing` make carries a `User-Agent`, so the
GitHub App calls, the OAuth token, refresh and revoke calls and the Resend send work on runtimes whose `fetch` adds
none (Cloudflare Workers), where GitHub and Resend answer 403 today.

## Context
- Issue #1964 (labels: bug, `pkg: connections`, `pkg: mailing`).
- `modules/connections/src/github-app/client.ts` (`apiHeaders`, `exchangeGithubUserCode`),
  `modules/connections/src/server/token-client.ts` (`postForm`), `modules/connections/src/user-oauth/client.ts`
  (bearer revoke), `modules/mailing/src/providers/resend.ts`.
- Precedent: `modules/auth/src/server/oidc/github.ts` sends `user-agent: softure-ai-auth`.

## Scope
- connections: default `softure-ai-connections`, overridable by a `userAgent` option on the GitHub App calls, the
  user-oauth calls and the module options (token, refresh, revoke); a caller's own `user-agent` header is never
  overwritten.
- mailing: `resend({ userAgent })`, default `softure-ai-mailing`.
- The fakes (`fake-github-app`, `fake-provider`) answer 403 to a request without a `user-agent`, like GitHub; a
  mailing test does the same for a fake Resend endpoint.
- CHANGELOG entries under `## Unreleased`; no version bump (the coordinator releases the batch).
- Out of scope: core's `requestJson` (a parallel change, #1965, edits core's HTTP files); Gmail/SMTP providers.

## Decisions (auto)
- No `userAgent` in core's `requestJson`: the issue marks it optional, #1965 edits the same core files in parallel,
  and a core change would make every dependent's release wait on core. Each package sets its own header.
- The module-level `userAgent` also fills in a missing `user-agent` on `requestWithConnection` calls (the app's own
  API calls through a connection), never replacing one the caller set: on Workers those calls would 403 too.

## Notes
- frame skipped: the issue names the defect, the files and the fix.
