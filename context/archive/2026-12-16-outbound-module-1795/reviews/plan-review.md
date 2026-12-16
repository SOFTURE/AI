# Plan review: outbound-module-1795

Verdict: approve with two adjustments, applied to the plan.

- Warning: two workers could both read the day's budget and overspend it. Fixed in the plan: the claim runs in one
  transaction under `pg_advisory_xact_lock` per mailbox and counts claimed rows with sent ones.
- Warning: Gmail has no idempotency key, so a stale claim cannot simply be resent. Fixed in the plan: the
  `Message-ID` is stored before the send and `findSentMessage` decides between "sent" and a resend.
- Suggestion (accepted as out of scope, issue to file): the admin page; `getMailboxOverview` gives it its data.
