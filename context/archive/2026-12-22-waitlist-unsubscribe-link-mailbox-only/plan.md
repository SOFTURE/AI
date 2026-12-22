# Plan: waitlist-unsubscribe-link-mailbox-only

## Approach
One phase, test first in `tests/next-join.test.tsx`: the request that creates a sign-up with
`unsubscribeLinkOnSuccess` gets `{ status: "ok" }` and no link; the option without the unsubscribe secret no longer
fails the setup.

## Phases
### Phase 1: no link in the join answer
- Tests first: replace the test that expects the link for a created sign-up and the test that expects the setup error.
- `src/next/actions.ts` (drop `getUnsubscribeUrl`), `src/server/setup.ts` (drop the secret check for the option),
  `src/options.ts` and `src/contract.ts` JSDoc (`@deprecated`), README, CHANGELOG, version 0.6.0.
- Done when: the waitlist tests, typecheck and lint pass.

## Progress
- [x] Phase 1: no link in the join answer — ce22087 (waitlist tests 200/200, typecheck, lint, language gate green locally)
