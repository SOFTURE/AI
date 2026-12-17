---
change_id: mailing-smtp-gmail-providers-1796
verdict: approved
---

# Plan review

Reviewed against change.md, research.md and the package on master (8f3e3d3).

- Scope covers every ask of the issue: both providers with their options and error mappings, reply-to,
  attachments and list headers through the shared MIME builder, idempotency through the ledger, tests without
  external calls, the README provider table and the Google Workspace DNS hints.
- Workers safety: the plan keeps `node:tls` out of every Workers entry (new `./smtp` subpath); the repository's
  workers guard will catch a slip.
- Safety: STARTTLS is mandatory before `AUTH`, so a downgraded server never sees the password; replies are logged
  as codes only; the Gmail error message is read only for its retry timestamp.
- Compatibility: additive only (new exports, a new optional DNS option, new CLI flags); `ProviderMessage` and the
  contract are unchanged.
- Risk: the test certificate comes from `openssl` at test time; both Linux CI and macOS ship it. The 429 one-hour
  threshold is a heuristic, documented in the README.

Verdict: approved, no changes.
