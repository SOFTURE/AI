---
change_id: mailing-smtp-gmail-providers-1796
title: "mailing: SMTP and Gmail API providers (issue #1796)"
status: archived
roadmap_item: null
issue: 1796
branch: claude/project-thread-l2221h
created: 2026-12-16
updated: 2026-12-16
archived_at: 2026-12-16
---

## Intent

Close [issue #1796](https://github.com/SOFTURE/AI/issues/1796): apps that send from their own mailbox (an adopting
app sends from a Google Workspace account) cannot use `@softure-ai/mailing`, whose only provider is Resend. Add two
providers behind the existing `MailProvider` contract:

- `smtp()`: host, port, TLS mode (implicit 465 / STARTTLS 587), user and password from the environment, a connection
  timeout and an IPv4 preference; SMTP replies map onto the module's outcomes (5xx rejected, 421/4xx unavailable,
  535 auth refused, Gmail's daily limit 550 5.4.5 quota exceeded).
- `gmail()`: Gmail API `users.messages.send` with an OAuth token from a `@softure-ai/connections` connection; 401/403
  refused, 429 user-rate unavailable, the daily limit quota exceeded, `reconnect_required` refused.

Both carry reply-to, attachments and the list-mail headers; idempotency stays with the delivery ledger. The README
provider table, and `checkSenderDns` hints for Google Workspace (SPF `_spf.google.com`, DKIM selector `google`).

## Context

Labels: `pkg: mailing`. Shared groundwork for an adopting app (a lead generator sending from Google Workspace).
No version bump here: the coordinator releases mailing in the next combined release.

## Constraints

- No external calls in tests: a local SMTP test server and a faked Gmail endpoint.
- `"."` stays Workers-safe: the SMTP client needs `node:tls`, so it lives in a Node-only subpath.
- Nothing of a mail (address, subject, body) reaches a log; a provider's reply text is never read or logged.
- No new runtime dependency unless the contract cannot be met without one.

## Notes

- Framing: skipped. The issue names the problem, the two providers and the error mapping.

## Done

- `gmail()` in `@softure-ai/mailing`: Gmail API upload with connections-shaped token callbacks, one refresh on 401.
- `@softure-ai/mailing/smtp`: `smtp()` on `node:net` / `node:tls`, STARTTLS before AUTH, reply mapping, env credentials.
- `buildMimeMessage()` shared by both; `Message-ID` and `X-Entity-Ref-ID` (kept by Gmail) derived from the idempotency key.
- `checkSenderDns({ spfInclude })`, `GOOGLE_WORKSPACE_DNS`, `softure-mail dns --google-workspace` / `--spf-include`.
- README provider table and sections, env vars in the manifest, CHANGELOG `## Unreleased`.
