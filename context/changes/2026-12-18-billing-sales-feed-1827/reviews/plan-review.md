# Plan review: billing-sales-feed-1827

Verdict: approve with notes.

- The advisory lock must be the last lock a writer takes, or it can deadlock with the account and entitlement locks:
  append the events after every other write of the transaction (checked per writer in phase 1).
- `getClosedRequestColumns` clears the invoice details, so a manual grant must read them before it closes the request.
- `requireApiToken` throws for an undeclared scope: the README must show `billing:feed` in `mcpAccess({ apiTokens })`.
- The backfill must order rows by time so the identity follows history; access events are not backfilled (they were
  never recorded), which the README says.
