# Plan: mailing-outreach-answers

## Approach
Two phases, a failing test first in each.

## Phases
### Phase 1: the sync stores the reply's sender and Message-ID
- Test (red first): a synced reply from another address keeps `from_address` and `rfc_message_id`.
- Migration 0011: `outreach_replies.from_address`, `outreach_replies.rfc_message_id`, `outreach_messages.answers_id`
  (references the reply, cascading; only with `follows_id`); schema; `handleMessage` stores both (a malformed value
  is stored as null).
- Done when: `npx vitest run modules/mailing/tests/outreach-replies.test.ts` passes.

### Phase 2: `queueOutreach({ answers })`
- Tests (red first): the answer goes to the reply's sender in thread-1 with `In-Reply-To` the reply's Message-ID and
  `References` the chain plus it; refused for an unknown reply, another mailbox, `follows` together, a `to` that is
  not the sender, a reply without a sender; suppressed when either address is suppressed (queue and send);
  `skipIfReplied` skips only on a later reply; access and erasure cover replies from the address.
- `queueOutreach`, dispatch (`settleFollowUps`, `readThreadContext`, `sendClaimed`), privacy, README, CHANGELOG
  `## Unreleased`, example app e2e migration list.
- Done when: `npx vitest run modules/mailing` passes; typecheck, lint green.

## Progress
- [x] Phase 1: the sync stores the reply's sender and Message-ID (e5f14638d; red first: the new sync test failed on the missing column; after: `npx vitest run modules/mailing/tests/outreach-replies.test.ts` 12 passed)
- [x] Phase 2: queueOutreach({ answers }) (1f300ef37; red first: 8 of 9 new tests failed; after: `npx vitest run modules/mailing` 1027 passed, `npm run typecheck`, ESLint on the package and the language gate green)
