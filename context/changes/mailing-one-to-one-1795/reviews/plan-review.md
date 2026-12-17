# Plan review: mailing-one-to-one-1795

Verdict: approve with notes (applied).

- Contract: `findSent` is optional, so Resend and custom providers keep working; the ledger asks it only for a retake.
- Migration number: this branch carries `0007`; #1797 on top takes `0008`.
- Privacy: outreach rows store the address (needed to send later); `exportOutreachRecipient` and
  `eraseOutreachRecipient` cover them, by recipient key.
- Scope check: the admin page stays #1804; the combined jobs rate limit stays out (pacing here is per mailbox slots).
- Risk: the Gmail thread send uses the JSON endpoint; tests assert both endpoints.
