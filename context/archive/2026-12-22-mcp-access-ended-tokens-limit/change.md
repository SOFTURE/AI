---
change_id: mcp-access-ended-tokens-limit
title: "mcp-access: tokens ended by a password change no longer count against the token limit"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-ljznyd
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
A password reset or change ends every token issued before it: the lookup refuses them and the token list hides
them. Issuing a new token still counts them against `maxTokensPerUser`, so an account whose allowance was full before
the change cannot issue a token again until the old ones expire or a prune job runs.

## Context
- `insertToken` (`src/server/tokens.ts`) locks the owner, deletes the owner's expired tokens, counts the hand-issued
  ones and refuses with `mcp-access.token_limit_reached` at the limit.
- `findValidToken` and `listAccessTokens` treat a token created before `users.password_changed_at` as ended;
  `pruneAccessTokens` deletes such tokens for every account.

## Scope
- `insertToken` also deletes, under the same lock, the owner's tokens issued before the last password change, so
  only tokens that still work take a place.
- A test in `tests/password-change.test.ts`; CHANGELOG entry and a patch version.
- Out of scope: other packages' findings of the same review.

## Decisions (auto)
- Delete the ended rows (as for expired ones) rather than count through a join: the rows can never work again,
  `pruneAccessTokens` deletes them anyway, and the count stays a single-table query.
- Patch release: a bug fix with no API change.

## Notes
- research skipped: the gap and its fix are confined to one function whose neighbours (`findValidToken`,
  `pruneAccessTokens`) already define "ended by a password change"; the context above is the research.
- frame skipped: the expected behaviour follows from the existing password-change rule.
