# Plan: mailing-one-to-one-1795

## Approach
Extend mailing in place. A mailbox is a named sending account (`mailing({ mailboxes })`) with its own provider,
sender, optional reader and optional pacing. Outreach (one-to-one) messages are stored with their content in
`mailing.outreach_messages` and sent through `deliverOnce` with the mailbox, so the ledger keeps dedupe, claims and
attempts. Replies are polled through the mailbox reader on a jobs sync cursor.

## Phases
1. **Mailboxes** (TDD): `mailboxes: Record<id, { provider, from, reader?, pacing? }>` in options; `OutgoingMail.mailbox`
   selects the provider and the sender (refused as `invalid_input` when unknown); a mail without it keeps the
   configured provider. Done when: tests for routing, unknown mailbox, `deliverOnce` with a mailbox.
2. **Threads and lost sends** (TDD): `OutgoingMail.threadId` → `ProviderMessage.threadId`; the sent outcome and
   `SentMail` / `DeliveryOutcome.sent` carry `threadId?` and `messageId?`; `MailProvider.findSent?` asked by
   `deliverOnce` before a retake (attempt > 1). Gmail: JSON endpoint with `threadId` for a thread send, the real
   `Message-ID` read after a send (403 or failure keeps the own), `findSent` by recipient search and
   `X-Entity-Ref-ID`. Done when: provider and ledger tests.
3. **Reader and classification** (TDD): `MailboxReader { getCursor, listChanges, getMessage }`, `gmailReader()`,
   `InboundMessage`, `classifyReply`, quoted-text cut, linear-time HTML to text. Done when: unit tests.
4. **Outreach queue and dispatch** (TDD): migration `0007` (`outreach_messages`, `outreach_replies`), pacing
   (window, warm-up, seeded slots), `queueOutreach`, `cancelOutreach`, `dispatchOutreach` (one send per mailbox and
   run under an advisory lock, follow-ups in thread, skip after a reply, suppression check, backoff from the ledger
   outcome), `getOutreachBudget`. Done when: dispatch tests with the fake provider.
5. **Replies and jobs** (TDD): `syncOutreachReplies` in `/jobs` (sync cursor per mailbox, `processSyncItem` per
   message, match, classify, suppress, `onReply`), `defineOutreachDispatchHandler`, `defineOutreachSyncHandler`.
   Done when: sync tests with a fake reader and `runDueJobs`.
6. **Docs and gates**: README sections, CHANGELOG, version bump, recipient export and erase for outreach rows,
   health tables. Done when: typecheck, lint, tests, build, doctor green.

## Done when
All phases ticked with evidence; gates green; PR with `Closes #1795`.

## Progress
- [x] 1 Mailboxes: `mailing({ mailboxes })`, `OutgoingMail.mailbox` routing provider and sender, refusal of an
  unknown mailbox or mailbox plus sender (`tests/mailboxes.test.ts` 7/7; senders and send-mail suites green; tsc and
  ESLint clean).
- [x] 2 Threads and lost sends: `OutgoingMail.threadId`, `SentMail.threadId/messageId`, `MailProvider.findSent`,
  `findSentMail` before a retake in `deliverOnce`, Gmail thread send, opt-in `readSent` (Message-ID read back, lookup by
  X-Entity-Ref-ID), fake provider threads. Evidence: `npx vitest run modules/mailing` 28 files / 768 tests passed,
  `tsc -p modules/mailing` and ESLint clean.
- [x] 3 Reader and classification: `MailboxReader` contract (`getCursor`, `listChanges` with `hasMore`, `getMessage`),
  `gmailReader()` (history of a label, page limit resumes from the last record, charset decoding, 404 as expired point
  or gone), `classifyReply` / `stripQuotedText` / `htmlToText` (linear), `mailboxes.<id>.reader`, `fakeMailboxReader`.
  Evidence: replies, gmail-reader and fake-reader suites 30/30; full mailing suite green; tsc and ESLint clean.
- [x] 4 Outreach queue and dispatch: migration `0007_create_outreach.sql` (`outreach_messages`, `outreach_replies`),
  `mailboxes.<id>.pacing` (time zone, window, warm-up, daily cap, gap) and `outreach.cooldownDays`, pure pacing,
  `queueOutreach` / `cancelOutreach`, `dispatchOutreach` (advisory lock per mailbox, one send per run, follow-ups in
  the conversation with In-Reply-To/References on the stored Message-ID, suppression check, sends through `deliverOnce`
  under `outreach:<scope>`, stale claims retaken through the ledger), `getOutreachBudget`. Evidence: outreach 22/22,
  pacing 15/15, mailboxes pacing options; full mailing suite 835+ green after the manifest update; tsc and ESLint clean.
- [x] 5 Replies and jobs: `syncOutreachReplies` in `/jobs` (jobs sync cursor per mailbox, a sync item per message,
  match by conversation or quoted Message-ID, kind by rules or the app's classifier, suppression `reply` / `bounce`
  (migration 0007 widens the source check), `onReply` in the item's transaction), `defineOutreachDispatchHandler`,
  `defineOutreachSyncHandler`; `outreach.quoteMarkers/optOutPatterns/classifyReply/onReply`; jobs peer `^0.1.7`.
  Evidence: outreach-replies 10/10 (incl. `runDueJobs`); full mailing suite 847/847; tsc and ESLint clean.
- [x] 6 Docs and gates: README (one-to-one section, options, migrations, health, GDPR, limitations), CHANGELOG
  Unreleased, `exportOutreachRecipient` / `eraseOutreachRecipient` (`tests/outreach-privacy.test.ts` 4/4), example
  app migration e2e list. No version bump (release pipeline). Evidence: `npx vitest run modules/mailing` 35 files /
  851 passed; `tsc -p modules/mailing`, ESLint, `lint:language`, `npm run build -w modules/mailing` and
  `npx softure-skills doctor` green.
