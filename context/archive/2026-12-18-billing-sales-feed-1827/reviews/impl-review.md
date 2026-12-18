---
change_id: billing-sales-feed-1827
verdict: approved
---

# Implementation review: billing-sales-feed-1827

- Every writer records its event inside the change's transaction after the change, so a refusal, a duplicate delivery
  or an unknown payment writes none; checked per writer in `tests/sales-events.test.ts`.
- The cursor is parsed strictly and bound as parameters; the horizon test on real Postgres goes red without
  `pg_snapshot_xmin`.
- Routes: token, scope, admin role, then query; every answer `no-store`; failures logged by label only. An independent
  security review of the diff found nothing to report.
- `./next` and `/server` do not import mcp-access; only `./feed` does (optional peer and optional `dependsOn`).
- Acceptance of #1827 met. Verdict: approved.
