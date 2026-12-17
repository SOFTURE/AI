---
change_id: mailing-one-to-one-1795
title: "mailing: paced one-to-one sending from a connected mailbox, with follow-ups and replies (issue #1795)"
status: archived
roadmap_item: null
issue: 1795
branch: claude/project-thread-yts9px
created: 2026-12-17
updated: 2026-12-17
archived_at: 2026-12-17
---

## Intent
An adopting app sends one-to-one outreach from its owner's own mailbox (Gmail through a connection, or SMTP): one
person writing to one business, paced like a person would, with follow-ups in the same thread, and the replies read
back. The owner decided this goes into `@softure-ai/mailing` and not into a new package: mailing already has the
providers (Resend, Gmail, SMTP from #1796), the delivery ledger (once per scope and recipient, claims, attempts),
suppressions and jobs-based delivery; `@softure-ai/jobs` already has sync cursors and a per-item ledger.

## Scope
1. Mailboxes: `mailing({ mailboxes })` names sending accounts, each with its own provider, sender and optional
   reader; `sendMail`, `deliverOnce` and `enqueueDelivery` take `mailbox` to send through one.
2. Threads at the provider: a mail can go into a provider thread and carry `In-Reply-To` / `References`; the send
   answer carries the provider's thread id and the `Message-ID` the mail really went out with (Gmail replaces a
   client's). The Gmail provider sends into a thread and reads the header back.
3. Paced one-to-one sending (`@softure-ai/mailing/one-to-one` server API and jobs handler): a queue with content,
   a local send window per mailbox, a daily cap with warm-up steps, seeded slots with a minimum gap, a cooldown per
   recipient, follow-ups in the first message's thread that are skipped after a reply, an opt-out or a bounce. The
   send goes through `deliverOnce` (scope per message), so dedupe, claims, attempts and suppressions are the ledger's.
4. Replies: a mailbox reader capability (Gmail: inbox history, message read), polled on a `@softure-ai/jobs` sync
   cursor with `processSyncItem` per message; matching by thread or quoted `Message-ID`, quoted text cut,
   classification (bounce, auto-reply, opt-out, reply; the app can plug in its own), suppression after a bounce or an
   opt-out, an `onReply` hook in the item's transaction.

## Out of scope
- Deliverability reports, blocklists and address verification (#1797, its own thread on this branch).
- A combined rate limit in jobs (minimum gap and a cap per period): its own change.
- The admin page (#1804).

## Constraints
- English in the repository; no private names in public text.
- Tests never reach Gmail; the Gmail adapter is tested against a fake fetch.
- Migrations forward only, with a rollback note.

## Decisions (auto)
- One-to-one mail goes out as `transactional` kind (no list footer, which would make a personal mail look like a
  newsletter); the one-to-one layer checks the suppression list itself before every send, and an opt-out reply
  suppresses the recipient. The app writes its own opt-out sentence.
- A stale ledger claim of a provider without an idempotency key (Gmail, SMTP) is resolved by asking the provider
  (`findSent`) for the mail with its `X-Entity-Ref-ID` before a retake, when the provider can.
- The reply cursor and the per-message dedupe are `@softure-ai/jobs` sync state, not tables of mailing's own.
- Logic carried over from the closed branch of PR #1805 (pacing, MIME threading, classification, Gmail reading).
- No version bump in this change: mailing's unreleased entries (#1796 too) ride the release pipeline's bump.
- The module's `privacy` flags stay off: one-to-one recipients have no account, so export and erasure go by address
  (`exportOutreachRecipient`, `eraseOutreachRecipient`); erasure keeps the suppression list.
- Pacing stays per-mailbox slots in mailing, not the jobs queue rate limit (`rateKey`, PR #1816): the cap depends on
  the mailbox's local day, warm-up and window, which a token bucket does not model.

## Notes
- frame skipped: the owner decided the placement (one-to-one sending into mailing) on 2026-12-17.

## Done
`@softure-ai/mailing` sends one-to-one mail from named mailboxes: `mailing({ mailboxes })` with provider, sender,
reader and pacing; thread sends and `findSent` for keyless providers (`gmail({ readSent: true })`); a paced queue
(`queueOutreach`, `cancelOutreach`, `dispatchOutreach`, `getOutreachBudget`) with cooldown, warm-up and follow-ups in
the conversation; reply sync (`gmailReader()`, `syncOutreachReplies`, jobs handlers) with classification, opt-out and
bounce suppression and an `onReply` hook; export and erasure by address. Migration `0007_create_outreach.sql`.
README, CHANGELOG (Unreleased). Mailing suite 851/851.

