# Plan: connections-mailing-user-agent

## Approach
Two phases, tests first in each: the fakes refuse a request without `user-agent` (existing suites turn red), then the
default header and the option make them green.

## Phases
### Phase 1: connections
- Fakes: `fake-github-app` and `fake-provider` answer 403 without a `user-agent`; tests that a custom `userAgent`
  reaches the fake and a caller's own header on `requestWithConnection` is kept.
- `DEFAULT_USER_AGENT = "softure-ai-connections"` exported; `userAgent` on `GithubAppCallOptions`,
  `UserOAuthCallOptions`, `TokenCallOptions` and the module options; set in `apiHeaders`, the code exchange,
  `postForm`, the bearer revoke, and `withCredentialHeader` when absent.
- README + CHANGELOG `## Unreleased`.
- Done when: `npx vitest run modules/connections` passes, typecheck and lint green.

### Phase 2: mailing
- Test: a fake Resend endpoint answers 403 without `user-agent`; default and custom value reach it.
- `resend({ userAgent })`, default `softure-ai-mailing`; README + CHANGELOG `## Unreleased`.
- Done when: `npx vitest run modules/mailing` passes, typecheck and lint green.

## Progress
- [x] Phase 1: connections (e93c129; red first: the fakes' 403 turned 101 connections tests red; after: `npx vitest run modules/connections` 243 passed, 4 skipped; `npm run typecheck` and ESLint green)
- [x] Phase 2: mailing (81d9dd5; red first: 21 resend tests failed on the fake's 403; after: `npx vitest run modules/mailing` 1009 passed; ESLint green)
