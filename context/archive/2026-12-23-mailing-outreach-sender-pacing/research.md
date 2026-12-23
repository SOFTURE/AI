# Research: mailing-outreach-sender-pacing

## Findings
- `queueOutreach` takes the sender from `mailboxes.<id>.from` only (the Message-ID's domain) and stores no sender;
  `dispatchOutreach` builds an `OutgoingMail` with `mailbox: id`, and `resolveRoute` sends it from the mailbox's
  `from`. `OutgoingMail.sender` names a configured sender and is not allowed together with `mailbox`.
- `findOutreachMailbox` / `listOutreachMailboxIds` read the static options; pacing (`timeZone`, `window`,
  `dailyCap`, `warmup`, `minGapMinutes`, `holidays`) feeds `readDay`, `getDueCount`, `sent_on`. Every count is per
  mailbox id (`outreach_messages.mailbox`).
- The bug: `getDueCount` = passed slots − used today. Slots are spaced by `minGapMinutes`, but nothing spaces the
  sends: with ten messages queued at 15:00 and seven slots passed, a once-a-minute dispatcher sends seven in seven
  minutes. `claimNext` reads no time of the last send.
- The job handler `defineOutreachDispatchHandler` calls `dispatchOutreach(context, { mailbox? })` with no options,
  and the admin page calls `getOutreachBudget(ctx, id)`: a run-time pacing that should reach both needs a module
  option read on each run, besides the call arguments.
- `getModule(config, id)` finds a module by id in `config.modules`, and `getMailingOptions` reads `module.options`,
  so a shallow copy of the config with one mailbox's `from` replaced routes one send from another address.
- Dependents alerts, auth, billing and waitlist pin `@softure-ai/mailing` `^0.3.0`.

## Options
1. Per-message `from` column + run-time pacing (argument and `resolvePacing` option) + a gap since the last send
   (chosen, both shapes the issue proposes).
2. A separate mailbox per campaign: rejected by the issue (caps and warm-up per id, reputation per account).
