---
change_id: mailing-smtp-gmail-providers-1796
---

# Research: SMTP and Gmail API providers

## The package today (master 8f3e3d3)

- `MailProvider.send(message, { signal })` answers a `ProviderOutcome` (`sent` with an id, or `rejected`,
  `unavailable`, `refused`, `quota_exceeded`); a throw reads as `unavailable`. `sendMail` owns validation, the
  timeout (the signal), the log line and the list-mail headers; a provider only serialises `ProviderMessage`.
- `resend()` is the only adapter (`src/providers/resend.ts`, exported from `"."`). It reads its key from the
  environment on every send and never reads the provider's error message (it can echo the address).
- `"."` is a Workers entry (`softure.workers`); `tests/repo/workers-entries.ts` allows `net` but not `tls`, so a
  TLS SMTP client cannot be reachable from `"."`, `./server`, `./next` or `./jobs`.
- Header values are validated without line breaks (`validate-mail.ts`); `RESERVED_HEADERS` keeps the envelope,
  subject and MIME headers out of `headers`, so the MIME builder owns them.
- Idempotency: `deliverOnce`, jobs and campaigns record every send in the ledger; the provider key only narrows the
  window of a retry after an unknown outcome. SMTP and Gmail have no idempotency key.
- `checkSenderDns` takes `dkimSelectors` and `spfHosts` but cannot require an SPF `include:`; the inbound check
  already has `missing-include` for Cloudflare.
- `@softure-ai/connections` gives `getAccessToken(ctx, { provider })` and `replaceRejectedToken(ctx, { provider,
  rejectedToken })`, both answering `Ok<{ accessToken }>` or a `connections.*` failure; `reconnect_required` is
  terminal, `refresh_failed` / `refresh_in_progress` are retryable.

## SMTP (RFC 5321, 3207, 4954, 3463)

- Implicit TLS on 465, STARTTLS on 587 (a server that does not offer STARTTLS must not get the password).
- Gmail answers `535 5.7.8` for bad credentials, `550 5.4.5 Daily user sending limit exceeded` for the daily limit,
  `421 4.7.0` when it throttles. 4xx is transient, 5xx permanent; 530/534/535 are authentication.
- Body lines are dot-stuffed and end in CRLF; quoted-printable keeps lines under 78 characters.
- No dependency is needed: `node:net` and `node:tls` cover the client; nodemailer would add a runtime dependency for
  a few hundred lines this package can own and test.

## Gmail API

- `POST https://gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType=media` with
  `Content-Type: message/rfc822` takes the raw message (up to 35 MB), answers `{ id, threadId, labelIds }`
  ([uploads guide](https://developers.google.com/workspace/gmail/api/guides/uploads)).
- Errors ([handle errors](https://developers.google.com/workspace/gmail/api/guides/handle-errors)): `{ error: { code,
  message, errors: [{ reason }] } }`. 401 invalid credentials; 403 `dailyLimitExceeded` (the project's quota),
  `rateLimitExceeded` / `userRateLimitExceeded` (request rate); 429 "User-rate limit exceeded" both for concurrency
  and for the daily mail sending limit, the latter "with a retry time" (`Retry after <RFC 3339>` in the message).
- Gmail rewrites `From` to the account or one of its verified send-as aliases.

## Google Workspace DNS

- SPF `include:_spf.google.com`, DKIM selector `google` (default when the admin generates the key).
