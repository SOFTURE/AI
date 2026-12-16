# Changelog

Newest first. Each version lists what changed for an app that uses the module. When an app has run a version in
production, the version gets a line `verified in: <app>@<commit>` ([docs/05](../../docs/05-adoption-playbook.md),
"Definition of done").

## 0.1.0

- First version (#1795): one-to-one mail from a connected mailbox. `queueMessage` and `cancelMessage`; `dispatchDue`
  sends at most one message per mailbox and run inside the local send window, at the day's cap with a warm-up, at
  slots seeded per mailbox and day; follow-ups go into their first message's thread and are skipped after a reply;
  an exactly-once ledger checks the mailbox for a message's `Message-ID` before a resend. `syncReplies` reads the
  mailbox's history, stores replies once with their kind (reply, auto-reply, bounce, opt-out), suppresses the
  recipient in mailing after a bounce or an opt-out and calls `onReply`. `gmailMailbox` (`/gmail`) over
  `@softure-ai/connections`, jobs handlers (`/jobs`), `exportRecipientData` and `eraseRecipient`,
  `getMailboxOverview`, a health check and `createFakeMailbox` (`/testing`).
