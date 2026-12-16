# Implementation review: outbound-module-1795

Verdict: approved.

- Matches the plan: the six phases are in, with the plan-review's points (advisory lock per mailbox, a Message-ID
  check before a resend, the admin page left out).
- Found during the review and fixed in this change: Gmail replaces the `Message-ID` a client writes, so threading and
  stale-claim recovery by the module's own id would fail on Gmail. The module now writes its id also in
  `X-Entity-Ref-ID`, stores the header Gmail gave the message after the send, and `findSentMessage` searches the
  recipient's sent messages since the claim and matches either header. Tests cover the fake mailbox replacing the id
  (follow-up headers, recovery) and the Gmail calls.
- Failure modes: a lost metadata read after a send keeps the message as sent with the module's id (threading falls
  back to Gmail's thread id); every mailbox failure is mapped to rejected, unavailable (backoff) or a refused sender
  (halt, attempt given back).
- Security: the token stays in `@softure-ai/connections`; no address or content is logged; SQL is parameterized.
- Open, as a follow-up issue: an admin page for the queue and the replies (out of scope here).
