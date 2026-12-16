---
change_id: outbound-module-1795
title: "outbound: a new module for one-to-one mail from a connected mailbox, paced, with replies read back"
status: archived
roadmap_item: null
issue: 1795
branch: claude/project-thread-yts9px
created: 2026-12-16
updated: 2026-12-16
archived_at: 2026-12-16
---

## Intent
An app sends one-to-one outreach from the owner's own mailbox (Gmail through `@softure-ai/connections`), not a bulk
provider: queued messages go out inside a local send window, at a daily cap that ramps up while the mailbox warms up,
at random slots spread through the window; follow-ups go into the same thread unless it got a reply; replies are read
back incrementally, classified (reply, auto-reply, bounce, opt-out) and handed to the app. Issue #1795.

## Context
- An adopting app (a B2B lead generator) does this today over SMTP/IMAP with an app password and hand-written pacing.
  The owner approved a new package for it.
- `@softure-ai/mailing` is list and transactional mail through a bulk provider (Resend); its suppression list and
  recipient keys are reused here, so one opt-out holds for both.
- `@softure-ai/connections` already holds the Google OAuth connection and `requestWithConnection` (refresh on 401).

## Scope
- New package `modules/outbound` (`@softure-ai/outbound` 0.1.0): options, mailbox provider contract, `gmailMailbox`,
  pacing, queue and dispatch with an exactly-once ledger, reply sync and classification, jobs handlers, privacy
  contributor, health check, fake mailbox, README, CHANGELOG.
- Out of scope: an admin page (follow-up issue; `getMailboxOverview` gives its data), an LLM reply judge (the app
  plugs one in through `classifyReply`), IMAP/SMTP or Microsoft Graph mailboxes (the contract leaves room), sequences.

## Decisions (auto)
- The queue holds the message content (subject, text, optional HTML) until it is sent; the address is kept in the row
  (needed to send later) and erased by `eraseRecipient` (recipients are not app users, so the module has no privacy
  contributor of its own; the app calls `exportRecipientData` / `eraseRecipient`); matching and opt-outs use mailing's
  recipient key.
- Exactly once without an idempotency key at Gmail: each message gets its `Message-ID` before the send; a claim left
  behind by a crash is resolved by asking the mailbox whether a sent message with that `Message-ID` exists
  (`findSentMessage`), and only resent when it does not.
- Gmail replaces a client's `Message-ID` on send. The module also writes its id in `X-Entity-Ref-ID`, the Gmail adapter
  reads the header Gmail gave the message after the send and the module stores that one (follow-ups and bounce
  matching use it); `findSentMessage` searches the recipient's sent messages since the claim and matches either
  header.
- Classification is language-neutral by headers (auto-reply, DSN bounce) and English defaults for opt-outs and quote
  markers; an app adds its own language patterns in options, or replaces the classifier.
- Pacing slots are seeded per mailbox and local date so every run of a day agrees; a slot plan is built from gaps, so
  it always terminates (no rejection sampling).

## Notes
- frame skipped: the owner decided the package; the shape is the issue.

## Done
- New package `@softure-ai/outbound` 0.1.0 (`modules/outbound`): queue with suppression, cooldown and dedupe; paced
  dispatch (window, warm-up, seeded slots, one send per mailbox and run); follow-ups in their thread; exactly-once
  recovery of lost sends; reply sync with classification, suppression and `onReply`; Gmail adapter
  (`@softure-ai/outbound/gmail`) through `@softure-ai/connections`; job handlers; fake mailbox for tests; recipient
  export and erase; health and overview.
- Follow-up: admin page, SOFTURE/AI#1804.

