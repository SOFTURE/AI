# Implementation review: mailing-outreach-lost-replies

Verdict: approve.
- Sender match: only after the thread and the quoted Message-ID found nothing, only for a single parsed sender
  address, only messages of the same mailbox already sent before the mail arrived, latest first. The key is the same
  `getRecipientKey` that queueing and suppression use, so a worker already needs `SOFTURE_EMAIL_KEY_SECRET`. The
  mailbox's own mail and mailer-daemon bounces never match by sender. A reply joins that message's thread, so
  `settleFollowUps` skips its follow-ups; an opt-out suppresses the address as before.
- Expired cursor: the current point is read before the list, so nothing that arrives during the recovery is skipped.
  The list starts one hour before the cursor's last move; replies already stored are filtered before any fetch, so
  the classifier never runs twice. A failed list or fetch keeps the old cursor: the next run takes the same path and
  the stored ones are skipped. `gap` stays true for a reader without the method (today's behaviour) and for a list
  cut short (Gmail lists newest first, so the page limit drops the oldest).
- The reader method is optional and the options check accepts it only as a function. gmailReader rounds `after:`
  down to whole seconds and reuses the single label; #2013 extends it to several labels.
- No migration, no version bump (CHANGELOG `## Unreleased`). Gates: `npx vitest run modules/mailing` 1028 passed,
  `tests/repo` 1068 passed, typecheck, ESLint and the language gate green in the commit hooks.
