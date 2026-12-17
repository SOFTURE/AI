# Plan review: mailing-admin-page-1804

Verdict: approve with notes (applied).

- Scope matches the issue: per-mailbox numbers, the queue with cancel, replies with kind, deliverability; editing and
  campaigns stay out.
- Migration: 0009 is the next free number on master (0008 is #1795's outreach). It holds no personal data, so export
  and erasure need no change.
- Authorization: the action checks the role before it reads the form, like the jobs actions; ids from the form are
  validated by `cancelOutreach` (UUID check, queued only).
- Privacy: the queue shows the recipient address to the admin role only; replies show an excerpt (first 200
  characters), not the whole text.
- Risk: the example app's migration e2e list must gain 0009, or e2e fails.
