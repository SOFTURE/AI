# Implementation review: mailing-outreach-answers

Verdict: approve.
- The sync stores the reply's sender only when it is one plain address and its `Message-ID` only in `<local@domain>`
  form; anything else is null, so a hostile header cannot reach an outgoing `In-Reply-To`. The columns carry CHECKs.
- `queueOutreach({ answers })` resolves the reply within the same mailbox, refuses a reply without a sender, a `to`
  other than the sender (by recipient key, so case and spaces do not matter) and `answers` with `follows`. The row's
  `follows_id` is the reply's message, so the answer waits for that send, is cancelled with it, skips the cooldown
  and is erased with it; `answers_id` cascades with the reply.
- Dispatch: the chain's `References` end with the reply's `Message-ID` (kept at 20), so `In-Reply-To` names the reply;
  without one it falls back to the module's last message as before. Suppression of the first recipient is checked
  again at send time. The skip rule compares `(created_at, received_at)`, so the answered reply never skips its own
  answer and a later one does.
- Privacy: export lists replies the address sent to someone else's message, erasure deletes them by sender address;
  the result types only gain fields (`replies`).
- No version bump: the CHANGELOG entry sits under `## Unreleased` for the combined release of #2011 to #2014.
