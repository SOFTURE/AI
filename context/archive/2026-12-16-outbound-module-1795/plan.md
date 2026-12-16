# Plan: outbound-module-1795

## Approach
- `modules/outbound` copied from `templates/package/`: `@softure-ai/outbound` 0.1.0, schema `outbound`, depends on
  `jobs` and `mailing`, optionally `connections` (only `gmailMailbox` uses it).
- Options (`outbound({ mailboxes, cooldownDays, maxAttempts, staleClaimMs, optOutPatterns, quoteMarkers,
  classifyReply, onReply })`), each mailbox `{ id, from, provider, timeZone, window: { start, end, days },
  dailyCap, warmup, minGapMinutes }`.
- Pacing (`src/pacing.ts`, pure): local date, weekday and minute in a time zone; warm-up cap by days since the first
  send; seeded slot plan; due count.
- Tables (`migrations/0001`): `messages` (queue and ledger), `replies`, `cursors`.
- Server: `queueMessage`, `cancelMessage`, `dispatchDue` (claim under an advisory lock, send, close; stale claims
  checked with `findSentMessage`), `syncReplies` (history cursor, match by thread, classify, store, hook, suppress on
  bounce and opt-out), `getSendBudget`, `getMailboxOverview`, privacy export and delete, health.
- MIME (`src/mime.ts`): RFC 5322 message with encoded headers, `Message-ID`, `In-Reply-To`, `References`,
  plain text or multipart/alternative, base64url `raw`.
- Classification (`src/classify.ts`, pure): bounce, auto-reply, opt-out, reply; quote stripping.
- Providers: `gmailMailbox({ provider, accountId })` over `requestWithConnection`; `createFakeMailbox()` in `/testing`.
- Jobs (`/jobs`): `defineOutboundDispatchHandler`, `defineOutboundSyncHandler`.

## Phases
1. **Package, options, pacing (TDD)**: skeleton, manifest, options schema, pacing functions. Tests: window edges,
   weekdays, warm-up steps, slot plan deterministic per day and mailbox, gap respected, cap larger than the window
   fits, DST day in Europe/Warsaw, due count.
2. **MIME and classification (TDD)**: header encoding (UTF-8 subject, display name), threading headers, multipart,
   base64url; bounce by sender and report type, auto-reply by headers, opt-out patterns, quote stripping.
3. **Schema, queue and dispatch (TDD, PGlite)**: migration with constraints, `queueMessage` (validation, duplicate
   scope, cooldown, suppression), `dispatchDue` (budget, window, sends in order, follow-up waits for its parent and is
   skipped after a reply, unavailable retried with backoff, refused halts, max attempts, stale claim found sent vs
   resent), `getSendBudget`, `cancelMessage`.
4. **Reply sync (TDD, PGlite)**: cursor init, matched reply stored once, our own messages ignored, bounce and opt-out
   suppress, hook in the same transaction, expired cursor resets with a gap flag, custom classifier.
5. **Gmail provider and jobs (TDD with a fake fetch)**: send body and thread id, error mapping (400, 403, 429 with
   retry-after, connections failures), history pages and 404, message parsing, find by `Message-ID`; job handlers map
   outcomes to job results.
6. **Privacy, health, overview, docs**: export and delete by owner id, health check of the tables, overview read,
   README (fixed sections), CHANGELOG, module.json; repo gates (typecheck, lint, tests, build).

## Done when
- Every phase's tests green; `npm run typecheck`, `npm run lint`, `npm test` (outbound and repo tests), `npm run build`
  green locally and in CI.

## Progress
- [x] 1 Package, options, pacing: `modules/outbound` from `templates/package/`, zod options with defaults, local window
  and warm-up caps, seeded slots (`npx vitest run modules/outbound/tests/pacing.test.ts` green).
- [x] 2 MIME and classification: RFC 2047 subjects, multipart/alternative, threading headers and `X-Entity-Ref-ID`;
  bounce, auto-reply and opt-out rules, quoted text cut (`mime.test.ts`, `classify.test.ts` green).
- [x] 3 Schema, queue and dispatch: migration `0001`, queue with suppression, cooldown and dedupe; one send per mailbox
  and run under an advisory lock, follow-ups in their thread, stale-claim recovery, backoff and refused-sender halt;
  the Message-ID the mailbox gave a message is stored (`queue.test.ts`, `dispatch.test.ts` green).
- [x] 4 Reply sync: history cursor, expiry reset, thread and quoted Message-ID matching, classification, suppression
  after a bounce or opt-out, `onReply` in the transaction (`sync.test.ts` green).
- [x] 5 Gmail provider and jobs: send, Message-ID read after send, `findSentMessage` by recipient search and header
  match, history pages, message parsing, failure mapping; dispatch and sync job handlers (`gmail.test.ts`,
  `jobs.test.ts` green).
- [x] 6 Privacy, health, overview, docs: `exportRecipientData`, `eraseRecipient`, `checkOutboundTables`,
  `getMailboxOverview`, README and CHANGELOG (`recipients.test.ts` green). Gates: `npx vitest run
  modules/outbound/tests/` 84/84, `npm run typecheck`, `npm run lint` (ESLint and the language gate) and `npm run
  build` exit 0; `tests/repo/release-tags.test.ts` and `readme-layout` pass with the new package. `deploy-workflows`
  fails locally only because the container has no `ssh-keygen` (CI has it).
