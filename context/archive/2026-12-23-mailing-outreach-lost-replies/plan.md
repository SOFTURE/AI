# Plan: mailing-outreach-lost-replies

## Approach
Two phases, a failing test first in each, in `modules/mailing/tests/outreach-replies.test.ts`.

## Phases
### Phase 1: a reply in a new conversation is matched by its sender
- Test (red first): a first message is sent, the recipient writes "Please stop writing to us" in a new thread; the
  sync stores an opt-out linked to that message, suppresses the address and the queued follow-up is skipped. A mail
  from an address we never wrote to stays unstored.
- `findRepliedMessage` falls back to the latest sent message of the mailbox whose `recipient_key` is the sender's key
  and whose `sent_at` is not after the message's `received_at`.
- Done when: `npx vitest run modules/mailing/tests/outreach-replies.test.ts` passes.

### Phase 2: an expired cursor reads what arrived since the last sync
- Tests (red first): with the fake reader, a reply delivered before the point expires is stored after the expiry and
  `gap` is false; an already stored reply is not fetched again; a reader without the method keeps `gap: true`; a list
  failure leaves the cursor; a cut-short list stores what it read and reports `gap: true`. gmailReader: the list
  request (query, label, pages, newest first turned oldest first, failures).
- `MailboxReader.listReceivedSince` and `ReceivedSinceOutcome` in the contract; `syncMailbox` recovery path; gmail
  and fake implementations; README, CHANGELOG `## Unreleased`.
- Done when: `npx vitest run modules/mailing` passes; typecheck, lint green.

## Progress
- [x] Phase 1: a reply in a new conversation is matched by its sender (bac8101; red first: 2 new tests failed, the new mail was not stored; after: outreach-replies 14 passed)
- [x] Phase 2: an expired cursor reads what arrived since the last sync (24f4d3e; red first: 8 new tests failed; after: `npx vitest run modules/mailing` 1028 passed, mailing tsc and ESLint green, tests/repo 1068 passed)
