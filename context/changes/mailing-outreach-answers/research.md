# Research: mailing-outreach-answers

## Findings
- `queueOutreach` with `follows` takes the parent's `to_address` and refuses any other recipient key
  (`outreach.ts`, the `getRecipientKey(parent.toAddress) !== recipientKey` check).
- `outreach_replies` stores the provider id, the matched message, kind, time and text; not the sender and not the
  reply's `Message-ID`. `InboundMessage` carries `fromAddress` (lowercase) and `headers["message-id"]`.
- `readThreadContext` walks `follows_id` for `References` and takes the thread id from the chain; `In-Reply-To` is
  the last element, always one of the module's own messages.
- `settleFollowUps` skips a queued follow-up when any reply/opt-out/bounce exists in the parent's provider thread,
  so an answer to a reply would be skipped by the reply it answers.
- `sendClaimed` checks suppression of `to_address` only. Erasure deletes messages by recipient key; replies cascade
  with their message. A reply's sender is personal data once stored, so access/erasure must cover it.
- The example app e2e lists every applied migration (`examples/next-app/e2e/migrations.spec.ts`).

## Options
1. `answers: <reply id>` on `queueOutreach`, the reply's sender and Message-ID stored by the sync (chosen, the
   issue's proposal).
2. Relax `follows` to accept any `to`: rejected, it cannot point `In-Reply-To` at the reply and would let a
   follow-up go to an unrelated address in an existing conversation.
