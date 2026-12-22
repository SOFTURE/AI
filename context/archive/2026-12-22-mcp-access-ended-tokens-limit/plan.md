# Plan: mcp-access-ended-tokens-limit

## Approach
One phase, test first against the module's PGlite database, as the other password-change tests do.

## Phases
### Phase 1: ended tokens leave the limit
- Test first (`tests/password-change.test.ts`): with `maxTokensPerUser: 2`, issue two tokens, move the clock, change
  the password; the list is empty and issuing a third token succeeds (fails today with
  `mcp-access.token_limit_reached`); another account's tokens are untouched.
- `insertToken`: inside the locked transaction delete the owner's rows created before `users.password_changed_at`
  (subquery on `auth.users`), next to the expired-row delete.
- CHANGELOG `## 0.7.14`, version bump of `@softure-ai/mcp-access` and the lockfile entry.
- Done when: the mcp-access tests, typecheck and lint pass.

## Progress
- [x] Phase 1: ended tokens leave the limit (e5e6b0fb8; red test first: `issued.ok` false before the fix; mcp-access suite 585/585, typecheck and lint green locally)
