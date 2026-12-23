# Plan review: mailing-gmail-reader-labels

Verdict: approve.
- One listing filtered by the message's labels keeps the single cursor the issue requires, and the page-limit cursor
  (last record id) stays valid because the loop is unchanged.
- The default reader sends the same requests as before, so no app changes behaviour; `labelId` stays as an alias
  (no breaking change for the dependents pinning `^0.3.0`).
- Keeping records without `labelIds` errs on reading too much, which the sync already handles; dropping them could
  lose an opt-out.
- No bump: the coordinator releases the mailing issues together; the entry goes under `## Unreleased`.
