# Research: outbound-module-1795

## What exists
- `modules/mailing`: `MailProvider` (Resend), `deliverOnce` ledger (`server/deliveries.ts`: claim in one upsert, close
  with one outcome, stale and uncertain claims, halting codes), suppression list by recipient key
  (`isSuppressed`, `suppressRecipient`, `getRecipientKey` keyed by `SOFTURE_EMAIL_KEY_SECRET`), `checkSenderDns`.
  No way to send inside an existing thread, no inbound side.
- `modules/connections`: `requestWithConnection(ctx, { provider, accountId }, options)` sets the bearer token and
  refreshes once on a 401; failures are `HttpJsonFailure` (`core.http_*` with `status`, `retryAfterSeconds`) or
  `connections.*` (`reconnect_required`, `not_connected`).
- `modules/jobs`: `defineJobHandler`, `retryJobLater`, `failJob`; schedules (`every: "1m"`) run once per period across
  workers; per-queue `rateLimit` and `breaker` exist but pacing here is per mailbox and per local day, so it lives in
  the module (a minute schedule dispatches what is due).
- `foundation/db` `createTestDatabase(modules)` gives PGlite with real migrations; mailing's tests show the pattern.
- An adopting app's Python mailer (reference only): window 08-13 Mon-Thu, warm-up caps 5/10/20 for days <3/<7/<14,
  then 30; slots seeded by date, at least 3 minutes apart; IMAP reply matching by `In-Reply-To`; regex classification.
- A Gmail client in another adopting app: history API with `historyTypes=messageAdded`, a 404 means the start point
  expired (Gmail keeps about a week), `messages/{id}?format=full` MIME tree.

## Gmail API facts used
- `POST users/me/messages/send` with `{ raw, threadId }`; the message joins the thread when `threadId` is set and the
  `Subject` matches and `In-Reply-To`/`References` name a message of the thread.
- `GET users/me/profile` gives `historyId`; `GET users/me/history?startHistoryId=…&historyTypes=messageAdded`
  pages with `nextPageToken`; 404 when the start is too old.
- `GET users/me/messages?q=rfc822msgid:<id>` finds a message by its `Message-ID` (sent mail included).
- 429 carries `Retry-After` for user-rate limits; 401 handled by connections; 403 is a refused account or scope.

## Risks
- Double send after a crash: covered by `findSentMessage` before a resend.
- Overspending the day's cap with two workers: the dispatch counts sent and claimed rows under a per-mailbox advisory
  lock in one transaction.
- DST: slots are minutes of the local wall clock inside the window; the local date and minute come from `Intl`.
