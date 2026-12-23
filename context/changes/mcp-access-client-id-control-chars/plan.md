# Plan: mcp-access-client-id-control-chars

## Approach
One phase, tests first: a data-layer test (`tests/oauth.test.ts`) that `findOAuthClient` answers `null` for ids with
control characters, and a `/token` case that answers 401 `invalid_client`; both fail before the guard. Then the guard.

## Phases
### Phase 1: guard client ids
- Tests first; then `/\p{Cc}/u` check in `findOAuthClient`; CHANGELOG `Unreleased` entry.
- Done when: mcp-access tests, typecheck and lint pass.

## Progress
- [ ] Phase 1: guard client ids
