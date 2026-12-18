---
change_id: billing-sales-feed-1827
verdict: approved
---

# Plan review: billing-sales-feed-1827

- Matches `change.md` scope; acceptance of #1827 is covered (403 on scope and on non-admin, exactly-once paging,
  refund after payment, erasure, README).
- Commit-order gap: addressed by the transaction-id horizon; a real Postgres test is required since PGlite has one
  connection (the existing `tests/postgres.ts` pattern, required in CI).
- Data minimisation: e-mail read at request time, invoice only where a request carried one, erasure by cascade and
  contributor. Accepted.
- Dependency direction: billing -> mcp-access only in `./feed`, optional peer. Check that `./next` and `/server` do
  not import it (architecture test).
- Risk: writers must record inside the transaction, never after; refusals and duplicates must write nothing. Tests
  named in Phase 1 cover it.
- Verdict: approved.
