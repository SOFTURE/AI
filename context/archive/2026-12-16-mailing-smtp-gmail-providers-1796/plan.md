---
change_id: mailing-smtp-gmail-providers-1796
status: archived
---

# Plan: SMTP and Gmail API providers (issue #1796)

Input: change.md, research.md. Complexity: medium (one package: two adapters, a MIME builder, DNS, docs).

## Phase 1: MIME builder (TDD)

Files: `modules/mailing/src/mime.ts` (new), `tests/mime.test.ts` (new).

1. Tests first: a text-only mail is one `text/plain; charset=utf-8` quoted-printable part; text + html is
   `multipart/alternative`; attachments wrap it in `multipart/mixed` with base64 parts (76-character lines) and
   RFC 2231 filenames for non-ASCII; non-ASCII subject and display names are RFC 2047 encoded words; every line ends
   in CRLF and stays under 998 characters; `Reply-To` only when set; extra headers pass through; a `Message-ID`
   derived from the idempotency key is the same for the same key, random otherwise; a `Message-ID` or `Date` in
   `headers` replaces the generated one.
2. `buildMimeMessage(message, { now })` answers `{ raw, messageId, envelopeFrom }` (Workers-safe: `node:crypto`,
   `Buffer`).

## Phase 2: `smtp()` in a Node-only subpath (TDD)

Files: `src/providers/smtp.ts` (new), `src/smtp/index.ts` (new export `./smtp`, not in `softure.workers`),
`package.json`, `tests/smtp.test.ts`, `tests/smtp-server.ts` (a local test server on `node:net` / `node:tls` with a
certificate made by `openssl` for the run).

1. Tests first, against the local server: STARTTLS on a plain port and implicit TLS, `AUTH PLAIN` with the user and
   password from `SMTP_USER` / `SMTP_PASSWORD` (or options), `MAIL FROM` the sender's address, `RCPT TO` the
   recipient, a dot-stuffed body; a server without STARTTLS never gets the password (`unavailable`); the reply
   mapping (535 refused, 550 5.4.5 quota exceeded, other 5xx rejected, 421 and 4xx unavailable); a missing password
   is `unavailable` with a log line naming the variable; a server that never answers is `unavailable` after
   `connectionTimeoutMs`; an aborted signal closes the socket; the log line carries the code and stage only.
2. Options: `host`, `port` (default 465 implicit / 587 starttls), `tls: "implicit" | "starttls"`, `user`,
   `password`, `connectionTimeoutMs` (default 10 000), `preferIpv4`, `ca` (a private CA, for tests), `name` (EHLO).

## Phase 3: `gmail()` (TDD)

Files: `src/providers/gmail.ts` (new, exported from `"."`), `tests/gmail.test.ts`.

1. Tests first, against a faked fetch: the upload request (URL, bearer, `message/rfc822`, the MIME body); `sent`
   with Gmail's id; a 401 gets one `replaceRejectedToken` and one retry, a second 401 is refused; 403 refused, 403
   `dailyLimitExceeded` quota exceeded, 403 rate reasons and 429 unavailable with `retryAfterSeconds`, a 429 whose
   retry time is an hour or more away quota exceeded; 400 rejected; 5xx unavailable; a token failure
   `connections.reconnect_required` (and every other code but the retryable two) refused, `refresh_failed` /
   `refresh_in_progress` unavailable.
2. Options: `getAccessToken()` and optional `replaceRejectedToken(rejected)` (shaped like connections' results, so
   mailing takes no dependency on connections), `userId` (default `me`), `endpoint`, `fetch`.

## Phase 4: Google Workspace DNS hints (TDD)

Files: `src/server/dns.ts`, `src/cli/run.ts`, `tests/dns.test.ts`, `tests/cli.test.ts`.

1. `checkSenderDns(domain, { spfInclude })`: the SPF record must include it, else `fail` `missing-include`.
2. `GOOGLE_WORKSPACE_DNS` (`dkimSelectors: ["google"]`, `spfInclude: "_spf.google.com"`) and
   `softure-mail dns --google-workspace` / `--spf-include <host>`.

## Phase 5: docs

`modules/mailing/README.md` (provider table, `smtp()` and `gmail()` sections, env vars), `module.json` / manifest
env (`SMTP_USER`, `SMTP_PASSWORD`), `CHANGELOG.md` `## Unreleased`.

## Decisions (auto)

- Own SMTP client on `node:net` / `node:tls` instead of nodemailer: no new runtime dependency, the reply mapping and
  the logging rules stay in this package's hands, and the client is a few hundred tested lines.
- `smtp()` lives in `@softure-ai/mailing/smtp` because `node:tls` is not Workers-safe; `gmail()` uses fetch and
  stays in `"."` next to `resend()`.
- One connection per mail: an adopting app sends tens of mails a day; pooling can come when an app needs it.
- `gmail()` takes token callbacks instead of importing connections: an app wires `getAccessToken(ctx, ...)` in one
  line, and mailing keeps its dependency list.
- The sent id is the Gmail message id; for SMTP the generated `Message-ID` (searchable in the sent folder).
- A 5xx before the recipient is `refused`, not `rejected`: it is about the sender or the connection.
- Idempotency stays with the ledger; the `Message-ID` derived from the key makes a duplicate recognisable.
- SMTP failures report no `httpStatus` (it is not HTTP); the reply code and enhanced code go to one log line.

## Progress

- [x] Phase 1: MIME builder (a9d61d1)
- [x] Phase 2: `smtp()` (a9d61d1)
- [x] Phase 3: `gmail()` (a9d61d1)
- [x] Phase 4: Google Workspace DNS hints (a9d61d1)
- [x] Phase 5: docs (a9d61d1)
