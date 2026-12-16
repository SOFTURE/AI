---
change_id: mailing-smtp-gmail-providers-1796
verdict: approved
---

# Implementation review

Reviewed the diff of a9d61d1 against plan.md and issue #1796.

- Every ask is covered: `smtp()` with host, port, TLS mode (implicit / STARTTLS), credentials from `SMTP_USER` /
  `SMTP_PASSWORD`, a connection timeout and `preferIpv4`; `gmail()` over connections-shaped token callbacks; the
  issue's error mappings (535 refused, 550 5.4.5 quota exceeded, 4xx unavailable, 5xx rejected; Gmail 401/403 refused,
  429 rate unavailable, daily limit quota exceeded, `reconnect_required` refused); reply-to, attachments and the list
  headers through `buildMimeMessage`; idempotency through the ledger, with a key-derived `Message-ID`; README
  provider table; `GOOGLE_WORKSPACE_DNS` and `--google-workspace`.
- Deviation, recorded: a 5xx before the recipient (greeting, EHLO, AUTH, `MAIL FROM`) is `refused` rather than
  `rejected`, because it is about the sender or the connection and every mail would fail the same way (the halting
  rule of runs then stops the campaign instead of burning through the list).
- Safety: STARTTLS is required before AUTH (tested: the password never reaches a server without it); an untrusted
  certificate is `unavailable`; log lines carry codes and stages only (tested: no address, no password); Gmail's
  error message is read only for its RFC 3339 retry time.
- Workers: `smtp()` is only in `./smtp`, outside `softure.workers`; `tests/repo/workers-entries.test.ts` passes.
- Tests: 12 MIME, 24 SMTP against a local server (STARTTLS, implicit TLS, PLAIN and LOGIN, timeouts, abort, SMTPUTF8),
  16 Gmail against a faked fetch, 5 DNS and 2 CLI cases. No external calls. Gates: typecheck, lint, build green.
- Fixed in review: test strings held Polish words, which the language gate refuses; replaced with German and
  Danish samples.
- Follow-up in review: the Gmail API replaces `Message-ID` on send (reported by the outbound change, #1795), so a mail
  with an idempotency key also carries `X-Entity-Ref-ID` (`getEntityRefId(key)`), which Gmail keeps; tested in
  `mime.test.ts` and `gmail.test.ts`, documented in the README.

Verdict: approved.
