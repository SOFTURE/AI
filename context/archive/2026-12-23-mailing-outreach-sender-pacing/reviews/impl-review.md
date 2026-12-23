# Implementation review: mailing-outreach-sender-pacing

Verdict: approve.
- Bug: `getDueCount` answers 0 while `minutesSinceLastSend < minGapMinutes`; the dispatcher reads the latest
  `sent_at` or live `claimed_at` of the mailbox inside the claim's lock, so two workers cannot both pass the gap. A
  rejected or requeued message sets no `sent_at` and keeps no live claim, so a refusal still costs no time. The
  issue's own scenario (ten messages at 15:00, 20-minute gap, a run a minute) now sends at minutes 0, 20 and 40.
- Run-time pacing: one resolution per mailbox and run (call > `outreach.resolvePacing` > static), parsed with the
  same schema as the options; the cap, warm-up and `sent_on` all follow the run's pacing, while every count stays
  keyed by the mailbox id. The admin page and the job handler pick up the resolver without code changes. An invalid
  pacing throws with the mailbox and the failing field.
- Sender: checked with `isMailbox` (no line breaks, one address) and on the mailbox's `from` domain, stored in a
  nullable column with a length CHECK; the Message-ID keeps the same domain. The send goes through a configuration
  copy whose mailbox has that `from`, so `OutgoingMail` and `resolveRoute` are untouched; the ledger, `findSent` and
  the provider stay the mailbox's.
- Version 0.3.4 (patch): every addition is optional, the migration only adds a nullable column, and alerts, auth,
  billing and waitlist pin `^0.3.0`. Gates: `npx vitest run modules/mailing` 1017 passed, `npm run typecheck`,
  ESLint on the package and the language gate green.
