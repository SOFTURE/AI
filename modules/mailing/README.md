# @softure-ai/mailing

Sends one mail to one recipient through a provider adapter and answers with a typed result, never a
throw, with the sender, reply-to, provider and timeout taken from configuration, an HTML body, and a
fake provider for tests. List mail gets signed one-click unsubscribe (RFC 8058) and a suppression
list. A delivery ledger sends a mail at most once per scope and recipient, an app's earlier history
can be imported into it, and `softure-mail` sends campaigns from a content file.

## 1. What it provides

- `mailing({ from, senders, replyTo, provider, timeoutMs, ... })` for `softure.config.ts` (section 3).
- `sendMail(context, mail, options)` in `@softure-ai/mailing/server` and `sendMail(mail, options)` in
  `@softure-ai/mailing/next` (on the registered config). The result is a core `Result`; a failure the
  provider answered with an HTTP status also carries it as `httpStatus`:

  | Result | Meaning | What the caller does |
  | --- | --- | --- |
  | `ok({ id, provider })` | the provider accepted the mail | keep `id` if it needs one |
  | `err("mailing.invalid_input")` | refused before anything left the process | fix the input; never retry |
  | `err("mailing.rejected")` | the provider refused this mail (4xx: bad address, key reused with another body) | do not retry the same request |
  | `err("mailing.provider_refused")` | the provider refused the account (401/403: missing, wrong or restricted API key, account not allowed to send) | stop sending: every mail fails the same way; fix the key or account, then retry |
  | `err("mailing.quota_exceeded")` | the account's sending quota is spent (429 that is not a rate limit: Resend's daily or monthly quota) | stop sending; retry when the quota renews |
  | `err("mailing.unavailable")` | provider down (5xx), 408, a rate limit (429 `rate_limit_exceeded`), a busy idempotency key, network, timeout, an answer without an id, no API key; for list mail also no unsubscribe secret or an unreadable suppression list | retry later with the same `idempotencyKey` |
  | `err("mailing.suppressed")` | a list mail to a recipient who unsubscribed; nothing was sent | skip the recipient; never retry |

- **List mail.** `kind: "transactional"` (the default) is mail the recipient needs whatever they
  unsubscribed from: resets, receipts, account notices. Any other kebab-case kind (`newsletter`,
  `product-updates`) is list mail: `sendMail` appends a footer with a signed unsubscribe link to the
  text and HTML bodies, adds `List-Unsubscribe: <one-click URL>` and
  `List-Unsubscribe-Post: List-Unsubscribe=One-Click`, and refuses the mail with `mailing.suppressed`
  when the recipient unsubscribed. An unsubscribe covers every list kind.
- The unsubscribe page (`/unsubscribe`) and the one-click route (`/api/mailing/unsubscribe`) in `/next`,
  each mounted with one line (section 4).
- `@softure-ai/mailing/server`: `isSuppressed(ctx, address)`, `findSuppressedAddresses(ctx, addresses)`
  (which of many addresses unsubscribed, for a report), `suppressRecipient(ctx, address)` (for
  scripts, bounce or complaint handlers), `unsubscribe(ctx, link, source)` (a link from
  `readUnsubscribeLink(params, config)`, or a bare token),
  `liftSuppression(ctx, address)` (a new explicit consent lifts the person's own opt-out),
  `buildUnsubscribeLinks`, `getRecipientKey`, and the footer and header helpers.
- **An `onUnsubscribed` hook**, run in the opt-out's transaction, so the consent ledger can record
  the withdrawal, and **`legacyUnsubscribe`**, which keeps unsubscribe links the app sent before it
  adopted the module working (section 10).
- **Sending once.** `deliverOnce(ctx, { scope, mail })` (`/server`, and `deliverOnce({ scope, mail })`
  in `/next`) sends a mail at most once per scope and recipient through the delivery ledger;
  `runDeliveries` does it for a whole list of recipients, with a limit, a pause and a dry run;
  `importDeliveries` (and `softure-mail import`) seeds it with the app's earlier history.
- **Deliveries through jobs.** `enqueueDelivery` and `defineDeliveryJobHandler` (`/jobs`) let an app enqueue a
  mail with its own write and have the `@softure-ai/jobs` worker send it, retrying while the provider is down.
- **Attachments.** `attachments: [{ filename, contentType, content }]` on a mail (an invoice PDF, a report, an
  export), checked against a count, a total size and a content type allow-list before anything is sent.
- **Preview and test send.** `previewMail(config, mail)` returns exactly what `sendMail` hands the
  provider, and `formatMailPreview(message)` prints it for a terminal; `softure-mail test` sends a mail to the configured `testAddress` and nowhere else.
- **A SQL surface** for the app's own queries: the views `mailing.delivery_outcomes` and
  `mailing.suppressed_recipients`, joined on keys from `getRecipientKey` (section 5).
- **Campaigns.** `sendCampaign`, `planCampaign` and the content file parser in `/server`; the
  `softure-mail campaign` command sends a campaign from a content file.
- **Sender DNS.** `checkSenderDns(domain)` and `softure-mail dns` report SPF, DKIM and DMARC, hold DMARC to a
  required minimum, and check the reply-to domain's MX, the provider's return-path hosts and an inbound
  service (Cloudflare Email Routing).
- **One-to-one mail.** Named mailboxes with their own provider, a paced queue per mailbox (`queueOutreach`,
  `dispatchOutreach`), follow-ups in the conversation, replies read back (`gmailReader()`, `syncOutreachReplies`) and
  classified, opt-outs and bounces suppressed (section below).
- The `MailProvider` contract and three adapters: `resend()`, `gmail()` (Gmail API with an OAuth connection) and
  `smtp()` (`@softure-ai/mailing/smtp`, Node only), table below.
- `@softure-ai/mailing/testing`: `fakeMailProvider()`, `fakeMailboxReader()` and `readMailOutbox(file)`.

```ts
import { sendMail } from "@softure-ai/mailing/next";

const result = await sendMail(
  { to: user.email, subject: messages.summary.subject, text, html },
  { idempotencyKey: `weekly-summary:${user.id}:${week}` },
);
if (!result.ok) return result; // a code; the UI shows getMailingErrorMessage(messages, result.error)

// List mail: footer, headers and the suppression check come with the kind.
await sendMail({ to: user.email, subject, text, html, kind: "newsletter" }, { idempotencyKey: `newsletter-12:${user.id}` });
```

From scripts and other modules, `/server` takes the context: `sendMail({ config }, mail)` for
transactional mail, `sendMail({ config, db }, mail)` for list mail (the suppression check reads
the database; list mail without `db` throws, as a wiring bug).

Rules that hold for every send:

- **One recipient.** `to` is exactly one address; a list is a loop. No cc or bcc.
- **Reply-To per mail.** `replyTo` (one address, checked like `to`) sends replies to that address
  instead of `mailing({ replyTo })`, e.g. the buyer of a request mailed to the operator:
  `sendMail({ to: operator, replyTo: request.account.email, subject, text })`. Without it the
  configured one is used; the `Reply-To` header stays refused.
- **Sender per mail, by name.** `sender` names one of `mailing({ senders })`, e.g. operator alerts from
  `alerts` and client mail from `from`: `sendMail({ to: operator, sender: "alerts", subject, text })`.
  Without it the mail goes out from `from`. It is never an address, so a request cannot choose the
  sender; an unknown name is `mailing.invalid_input` (`fields=sender`) and nothing is sent.
  `deliverOnce` and `enqueueDelivery` carry it as part of the mail (`buildMail` returns it), and
  `previewMail` shows the resolved `From`.
- **Text always, HTML optionally.** `text` is required; `html` is a string the app rendered (from a
  template string or React email components rendered to a string: the module does not render).
- **Headers cannot take over the mail.** `headers` is for headers like `List-Unsubscribe`;
  `From`, `Sender`, `To`, `Cc`, `Bcc`, `Reply-To`, `Subject`, `Return-Path`, `Content-Type`,
  `Content-Transfer-Encoding` and `MIME-Version` are refused in any case, as are line breaks in
  values and the subject.
- **Nothing of the mail is logged.** One line per failure:
  `mailing: send failed provider=resend reason=rejected status=422` (with `fields=to,subject` for
  invalid input, and `attachments=application/pdf:48213,text/csv:512` when the mail has attachments: content
  type and size only). Provider refusal messages are never read: they can echo the address.
- **Timeout.** After `timeoutMs` the provider's signal aborts and the send answers `unavailable`,
  even when the provider ignores the signal.
- **List mail fails closed.** No secret or an unreadable suppression list means nothing is sent.
  A list mail cannot bring its own `List-Unsubscribe` or `List-Unsubscribe-Post`: the module writes
  them (`invalid_input`).

**Attachments.** A mail can carry files, e.g. a received cost invoice forwarded to a bookkeeping service's import
address, an invoice or monthly report the app generated, or an export the user asked for:

```ts
import { sendMail } from "@softure-ai/mailing/next";

await sendMail(
  {
    to: bookkeeping.importAddress,
    subject: `Cost invoice ${invoice.number}`,
    text: "Cost invoice attached.",
    attachments: [{ filename: `invoice-${invoice.number}.pdf`, contentType: "application/pdf", content: pdfBytes }],
  },
  { idempotencyKey: `cost-invoice:${invoice.id}` },
);
```

- `content` is a `Uint8Array` (a Node `Buffer` is one), at least one byte. The module sends the bytes as given.
- Checked before anything leaves the process, else `mailing.invalid_input` with `fields=attachments`: at most
  `attachments.maxCount` files (default 10); at most `attachments.maxTotalBytes` raw bytes in all (default and
  maximum 28,000,000: base64 grows them by a third, about 37.3 MB on the wire, under the 40 MB a mail may have at
  Resend); a filename of 1 to 255 characters without `/`, `\`, control characters, `.` or `..`; a content type
  (`type/subtype`, parameters allowed) on the allow-list. The default list (`DEFAULT_ATTACHMENT_CONTENT_TYPES`) has
  PDF, plain text, CSV, calendar, JSON, XML, ZIP, XLSX, DOCX, PNG, JPEG, GIF and WebP; HTML, SVG, scripts and
  executables are left out. `mailing({ attachments: { contentTypes } })` replaces it with the app's own list.
- **Only a provider that delivers them gets them.** A provider declares `supportsAttachments: true` (`resend()`
  and `fakeMailProvider()` do); for any other a mail with attachments is `mailing.invalid_input`
  (`cause=provider_without_attachments`), so an adapter written before attachments existed never drops a file.
- **Logs and dry runs.** The failure line names content types and sizes, never filenames (they are the app's text
  and often name a person or an invoice, like the subject) or bytes. `describeAttachments(attachments)` gives
  `{ filename, contentType, size }[]` for the app's own records; `previewMail` returns the attachments and
  `formatMailPreview` lists them as `invoice-42.pdf (application/pdf, 48213 bytes)`.
- **Queued mail references files.** A delivery through jobs (`enqueueDelivery`) never carries bytes: the job payload
  holds the app's ids (`{ invoiceId }`), `buildMail` loads the file from the app's storage on every attempt, and
  `enqueueDelivery` throws for a payload with a `Uint8Array`, `Buffer` or `ArrayBuffer` in it. The app keeps the file
  (its storage, its retention) until the job is done; it must return the same bytes each attempt, like the body.
- The delivery ledger stores nothing of the mail, attachments included.

**The recipient key.** Every store of the module (suppressions, the delivery ledger) and every link
names a recipient by `getRecipientKey(address)`: base64url PBKDF2-HMAC-SHA256 of the trimmed, lowercased
address (10 000 rounds, 32 bytes), keyed by `SOFTURE_EMAIL_KEY_SECRET`. Without the secret a key cannot be
matched to an address, not even against a list of candidates. `@softure-ai/privacy` derives its email key the
same way from the same secret, so an unsubscribe can withdraw that address's consents. A missing or short
secret throws a `SoftureConfigError` at the first key (list mail answers `unavailable` instead, see section 6).

**How a link works.** The link carries `r`, the recipient key, and `t`, the base64url HMAC-SHA256 of a fixed prefix plus `r` under
`MAILING_UNSUBSCRIBE_SECRET`. The address never appears in a URL, and the suppression table stores
only `r`. The page (footer link) shows a button and changes nothing on open: mail scanners open
links. The one-click route takes a mail client's POST without a session, verifies before touching
the database and answers 200 (recorded, also again), 400 (link does not verify; 200 with
`oneClickInvalidLinkStatus: 200`) or 500 (database failure, so the client retries); a GET redirects
to the page. The whole link is a credential: it is
never logged.

### Sending once: the delivery ledger

`deliverOnce` claims a row in `mailing.deliveries` for the scope and the recipient before it calls
`sendMail`, and closes it with one outcome. A second call for the same scope and recipient (any
case or spacing of the address) sends nothing:

```ts
import { deliverOnce } from "@softure-ai/mailing/next";

const outcome = await deliverOnce({
  scope: `billing.trial-ending:${subscription.id}`,
  mail: { to: user.email, subject, text, kind: "account-notices" },
});
```

| Outcome | Meaning |
| --- | --- |
| `{ status: "sent", id }` | sent now |
| `{ status: "rejected", reason, httpStatus? }` | refused now, for good: `mailing.suppressed`, `rejected`, `invalid_input`, or `unavailable` on the last attempt |
| `{ status: "done", outcome }` | an earlier call closed it (`sent` or `rejected`); nothing sent |
| `{ status: "in-flight" }` | another sender holds a fresh claim; nothing sent |
| `{ status: "uncertain" }` | a claim older than `uncertainClaimMs` is open: its send may have gone out; nothing sent (see Retries) |
| `{ status: "retry-later", httpStatus?, retryAfterSeconds? }` | the provider was unavailable; the claim is released, call again later (after `retryAfterSeconds` when the provider named a wait), or let a job do it (Deliveries through jobs) |
| `{ status: "halted", reason, httpStatus?, retryAfterSeconds? }` | `mailing.provider_refused` or `mailing.quota_exceeded`: the account cannot send. The claim is released with its attempt given back; stop sending and call again once the account can send |

- **Scopes** name what the mail is about and are the only registration a lifecycle mail needs:
  `<module>.<event>:<entity>` (`billing.trial-ending:sub_42`, `waitlist.welcome:<signup id>`).
  Lowercase letters, digits and `._:-`, at most 128 characters. Campaigns use `campaign:<id>`.
- **Idempotency key.** The ledger sends with `<scope>:<recipient key>`; callers do not pass one.
- **Retries.** `unavailable` releases the claim (`pending`); the fifth attempt (`maxAttempts`) that
  is still unavailable closes the row as `rejected`. Five rides out a short provider outage across
  a few runs, while a provider that keeps failing on one mail does not keep it open forever. An app
  that retries on its own schedule sets `mailing({ maxAttempts: null })` (or passes it per call):
  `unavailable` then always releases the claim and never closes the row. A halt (`provider_refused`, `quota_exceeded`)
  never closes a row and never uses up an attempt, so a run with a bad key loses no recipient. The
  provider's HTTP status of the last failed answer is kept in `provider_status`.
- **Interrupted sends.** A process that dies between the send and the outcome leaves a claim; after
  `staleClaimMs` (15 minutes) another call takes it over and sends again with the same idempotency
  key, which the provider folds into the first send while it keeps the key (Resend: 24 hours). A
  claim older than `uncertainClaimMs` (23 hours) is `uncertain`: the provider may have forgotten the
  key, so a retake could mail twice, and it waits for an operator. Check the provider's log, then
  pass `retakeUncertain: true` (`softure-mail campaign --resend-uncertain`) to send it anyway. Both
  windows are module options, and `deliverOnce(ctx, delivery, { staleClaimMs, uncertainClaimMs })`
  overrides them per call. Outcomes are fenced by the attempt number, so a sender that lost its
  claim cannot overwrite the one that took over.
- A malformed scope or kind throws (a bug); a database failure propagates.

### Deliveries through jobs: `@softure-ai/mailing/jobs`

A mail sent from a request path (a welcome mail, a notice) should not be lost when the provider is down, nor slow
the request. With `@softure-ai/jobs` (an optional peer dependency) the app enqueues the delivery in the same
transaction as its own write, and the jobs worker sends it through `deliverOnce`, retrying until it is sent. The
job runs at least once; the ledger and its idempotency key make the mail go out once.

```ts
// softure.config.ts: a queue for the mail, next to the mailing module
jobs({ queues: { "mail.welcome": { maxAttempts: 8, backoff: { baseSeconds: 30, maxSeconds: 3600 } } } }),
mailing({ from: "Example <hello@mail.example.com>", provider: resend() }),

// src/jobs/handlers.ts: the handler builds the mail from the app's data when it runs
import { defineDeliveryJobHandler } from "@softure-ai/mailing/jobs";

export const handlers: JobHandlers = {
  "mail.welcome": defineDeliveryJobHandler({
    payload: z.object({ userId: z.string() }),
    buildMail: async ({ userId }, { db }) => {
      const user = await findUser(db, userId);
      return user === null ? null : { to: user.email, subject: "Welcome", text: renderWelcome(user) };
    },
  }),
};

// the request: enqueue with the write, answer at once
import { enqueueDelivery } from "@softure-ai/mailing/jobs";

await db.transaction(async (tx) => {
  const [user] = await tx.insert(users).values(input).returning();
  await enqueueDelivery({ db: tx, clock, config }, { queue: "mail.welcome", scope: `app.welcome:${user.id}`, payload: { userId: user.id } });
});
```

- **The payload holds ids, never the mail.** `enqueueDelivery` stores `{ scope, payload }`; no address, name or
  token reaches `jobs.jobs`. `buildMail` reads the app's data on every attempt, before the ledger is read, so it
  must have no side effects and return the same mail each time: the provider refuses a different body under the
  same idempotency key (`mailing.rejected`). A link with a one-time token must be reproducible per request (derive
  the token from the request's row, or store it encrypted), never minted per attempt. `buildMail` returning `null`
  ends the job as done with nothing sent (the account is gone). Attachments are loaded in `buildMail` from the
  app's storage by an id in the payload; bytes in the payload throw (section 1, Attachments).
- **The scope is the ledger key and the job's dedup key.** One scope per mail the app means to send once:
  `auth.password-reset:<request id>`, `app.welcome:<user id>`. While a job for it is pending or running, a second
  `enqueueDelivery` returns that job (`isDuplicate: true`). `runAt`, `delaySeconds` and `maxAttempts` pass through to
  `enqueueJob`; a malformed scope throws.
- **Outcomes** (`getDeliveryJobResult`, also exported for an app that writes its own handler):

| `deliverOnce` | Job |
| --- | --- |
| `sent`, `done` | succeeded |
| `rejected` (`invalid_input`, `suppressed`, `rejected`) | failed at once with the reason |
| `retry-later` | retried after the provider's `Retry-After`, else after the queue's backoff (`mailing.unavailable`) |
| `halted` | the same, with `mailing.quota_exceeded` or `mailing.provider_refused`: the job waits while the account is fixed |
| `in-flight` | retried once the other sender's claim could be stale (`staleClaimMs`), as `mailing.delivery_in_flight` |
| `uncertain` | failed as `mailing.delivery_uncertain`: the operator checks the provider's log first |

- **Attempts are the job's.** The handler calls `deliverOnce` with `maxAttempts: null`, so the queue's
  `maxAttempts` decides when a delivery stops; the ledger never closes it as rejected for being unavailable. A job
  that runs out of attempts leaves the ledger row `pending`: `retryJob(ctx, id)` (`@softure-ai/jobs/server`) runs it
  again, and the ledger still sends at most once. `deliverOptions` passes the claim windows
  (`staleClaimMs`, `uncertainClaimMs`, `retakeUncertain`) to `deliverOnce`.
- Without jobs, `deliverOnce` keeps its own attempt counting (`maxAttempts`, Retries above): nothing changes for an
  app that does not import `/jobs`. Campaigns and `runDeliveries` stay operator commands that stop at an outage.

### Many recipients at once: `runDeliveries`

Lifecycle mail (a trial that ends, a renewal) goes to every recipient a query finds, each at most
once. `runDeliveries` loops over the recipients, builds each one's delivery and sends it through
`deliverOnce`:

```ts
import { runDeliveries } from "@softure-ai/mailing/next"; // or /server with ctx first

const summary = await runDeliveries(
  {
    recipients: await listTrialsEndingThisWeek(),
    build: (trial) => (trial.email === null ? null : {
      scope: `billing.trial-ending:${trial.subscriptionId}`,
      mail: { to: trial.email, subject: messages.trialEnding.subject, text: renderText(trial), kind: "account-notices" },
    }),
  },
  { limit: 80, pauseMs: 500 },
);
// { dryRun, recipients, skipped, sent, rejected: { "mailing.suppressed": 1, … }, done, inFlight, retryLater,
//   uncertain, halted, remaining }
```

- `recipients` is an iterable or async iterable of anything; `build` returns the delivery (or a
  promise of it), or `null` to skip the recipient (`skipped`, nothing stored).
- **It stops at the account.** A refused key or a spent quota (`halted`) ends the run at once:
  `halted: { reason, httpStatus }`, `remaining: null`; that recipient and the rest go out on the
  next run. Rejections of one mail (`suppressed`, `rejected`, `invalid_input`) are counted and the
  run goes on.
- **It stops at an outage.** The first mail the provider cannot take now (`retry-later`: 5xx, a
  timeout, a 429 rate limit) ends the run the same way, as `halted: { reason: "mailing.unavailable",
  httpStatus }`: every following mail would get the same answer and spend one of its `maxAttempts`.
  `stopOnRetryLater: false` keeps the run going instead.
- **`limit`** counts the mails handed to the provider, like `sendCampaign`'s; once reached, the rest
  of the list is only counted: `remaining` is how many the next run would send. **`pauseMs`**
  pauses after each of those mails.
- **`dryRun: true`** reads the ledger and the suppression list and checks each mail, and writes and
  sends nothing: `sent` is then what would reach the provider.
- Every delivery needs `SOFTURE_EMAIL_KEY_SECRET`, and list mail also `MAILING_UNSUBSCRIBE_SECRET`: without
  them the run throws at the first delivery that needs one, before any claim, instead of using up every
  recipient's attempts.
- `onDelivery(outcome)` sees every outcome (never the address); `deliverOnce`'s options
  (`maxAttempts`, `retakeUncertain`, the claim windows) pass through.

### Importing an existing history

An app that already kept its own once-only records (which campaign went to which signup, which
notice went to which user for which period) seeds the ledger before its first `deliverOnce` or
campaign run; otherwise that run mails everyone again. Map each record to the scope the module
will use for it and import:

```ts
import { importDeliveries } from "@softure-ai/mailing/server";

const result = await importDeliveries(ctx, [
  { scope: "campaign:2026-09-launch", address: "ada@example.org", status: "sent", finishedAt: "2026-09-20T10:15:00Z", kind: "newsletter" },
  { scope: "account.trial-ending:user_7", address: "bob@example.org", status: "rejected", finishedAt: row.sentAt, reason: "mailing.rejected" },
]);
if (!result.ok) console.error(result.problems); // [{ index, problem }]: nothing was written
else console.log(result.value); // { rows, imported, alreadyPresent, duplicates }
```

Or from a file, one JSON object per line with the same fields:

```bash
softure-mail import history.jsonl --dry-run   # checks the file, writes nothing
softure-mail import history.jsonl
docker compose exec -T app npx softure-mail import - < history.jsonl   # inside the app's container
```

- Rows: `scope`, `address` (only its key is stored), `status` (`sent` or `rejected`), `finishedAt`
  (a date or ISO string, not in the future), optional `providerMessageId` (sent rows; history
  rarely kept it, and an imported sent row may go without), `reason` (rejected rows: one of
  `mailing.invalid_input`, `rejected`, `unavailable`, `suppressed`; default `mailing.rejected`) and
  `kind` (default `transactional`).
- **Every row is checked before anything is written**; problems name the row (the file's line) and
  the field, never the address.
- **Idempotent.** A row whose scope and recipient the ledger already has (imported earlier, or sent
  by the module) is left as it is and counted as `alreadyPresent`; re-run the same import after a
  failure. Two input rows for the same scope and recipient count once (`duplicates`).
- Imported rows are closed (`sent` or `rejected`), with `imported_at` set and no `campaign_id`:
  `deliverOnce`, `planCampaign` and `sendCampaign` match a delivery by scope, so they skip it.
- Unsubscribes the app recorded go to `suppressRecipient`, not here: the suppression list is what
  stops future campaigns.

### Campaigns: `softure-mail campaign`

A campaign is one list mail to many recipients through the ledger. The content file is frontmatter
and a plain-text body; `html` (optional) names a file next to it:

```text
---
id: 2026-10-launch
kind: newsletter
subject: Something new in Plan
html: launch.html
---
Hello,

we shipped something.
```

```bash
softure-mail campaign launch.md --recipients recipients.txt --dry-run   # counts and previews, sends nothing
softure-mail campaign launch.md --recipients recipients.txt              # sends
```

- **The dry run previews the mail** as the provider would get it: sender, reply-to, subject, the
  RFC 8058 headers, the text and HTML bodies with the footer. It is rendered for `testAddress`
  (else `recipient@example.com`), with addresses masked (`o*******@example.com`) and the link
  signatures replaced by `<signature>`, so the output is safe to paste. Without
  `MAILING_UNSUBSCRIBE_SECRET` it says so instead.
- **No pasted footers.** Content that carries an unsubscribe link (the app's unsubscribe or one-click
  path, or a signed `r=…&t=…` pair) or the footer's copy in any locale is refused before anything
  runs: the module adds a footer signed for each recipient, and a link pasted from a sent mail would
  let every recipient unsubscribe the person it was signed for. `getCampaignProblems(content, config)`
  runs the same check (links on the app's own origin; a link to another site is left alone), and
  `sendCampaign` and `planCampaign` refuse such content.
- **Kind aliases.** `mailing({ kindAliases: { news: "newsletter" } })` lets a content file (and
  `softure-mail test --kind`) say `kind: news`; the campaign is stored and sent as `newsletter`.
- **Masked output.** No command prints a full address or a working unsubscribe link.

- The recipients file holds one address per line (`#` comments and blank lines skipped).
- **Recipients from the database.** Without `--recipients` the command asks
  `mailing({ listCampaignRecipients })`, which lists the addresses from the app's own data
  (duplicates are fine; the filter and the suppression list still apply):

  ```ts
  listCampaignRecipients: async ({ kind }, ctx) => listOptedInAddresses(ctx.db, kind),
  ```

- **Where it runs.** The command needs the database (the ledger) and the provider key, so it runs
  where both are: inside the app's container. When the database is not reachable from the
  operator's machine, send the content file on standard input (`-`) and let the recipients come
  from `listCampaignRecipients` (or pass `--recipients -` with the content as a file in the image):

  ```bash
  ssh app-host 'cd /srv/app && docker compose exec -T app npx softure-mail campaign - --dry-run' < launch.md
  ssh app-host 'cd /srv/app && docker compose exec -T app npx softure-mail campaign -' < launch.md
  ```

  With the content on standard input, its `html:` file is looked up in the working directory.
- **Through `softure-deploy run`.** An app deployed with `@softure-ai/deploy` runs the command in the
  live container without a shell on the server. `softure-deploy run` passes only `--key=value`
  words, so the content file goes as `--content-file=<file>` (read on the operator's machine and sent
  on standard input) and the recipients come from `listCampaignRecipients`. One file travels per
  run, so such a campaign has no `html:` file. One runner per command in `scripts/ops/`, which the
  app's Dockerfile bundles into `ops/<name>.mjs`:

  ```ts
  // scripts/ops/mail-campaign.ts
  import { runMailCli } from "@softure-ai/mailing/cli";
  import config from "../../softure.config";

  process.exitCode = await runMailCli({ config, argv: ["campaign", ...process.argv.slice(2)] });
  ```

  ```bash
  softure-deploy run --host=app-prod mail-campaign --content-file=launch.md --dry-run
  softure-deploy run --host=app-prod mail-campaign --content-file=launch.md --limit=80
  softure-deploy run --host=app-prod mail-test --content-file=launch.md   # scripts/ops/mail-test.ts: argv ["test", ...]
  ```

  The exit status is the command's: 0 done, 1 failed or incomplete, 2 usage.
- The command loads `softure.config.*` like `softure migrate` (or `--config <file>`), opens the
  config's `database.handle` when set, otherwise its own connection on `database.url`, and needs `SOFTURE_EMAIL_KEY_SECRET`
  (also for `--dry-run`) and `MAILING_UNSUBSCRIBE_SECRET` (campaigns are list mail). Run `softure migrate` first.
- Sends go one at a time with a 500 ms pause (`--pause-ms`; Resend allows 2 requests per second by
  default). Unsubscribed recipients are rejected without a send and never retried.
- **Recipient filter.** With `mailing({ filterCampaignRecipient })` every recipient is checked before
  the ledger is touched, e.g. against the consent scope the app stored for the address. A refused
  recipient is counted as `filtered out` and gets no row, so a later run sends to them once they
  qualify:

  ```ts
  mailing({
    from: "…",
    provider: resend(),
    filterCampaignRecipient: async ({ address }, ctx) => hasNewsletterConsent(ctx.db, address),
  }),
  ```

- **A refused key, a spent quota or an outage stops the run** at the first such answer (an outage is
  `retry-later`: 5xx, a timeout, a 429 rate limit): the command prints why (with the HTTP status) and
  exits 1; that recipient and every one after it are left for the next run. `sendCampaign` returns the
  same as `halted: { reason, httpStatus }` (`reason` is `mailing.unavailable` for an outage);
  `stopOnRetryLater: false` keeps it going past an outage.
- **Instalments with `--limit <n>`.** On a plan whose daily quota is shared with other mail (Resend's
  free plan gives 100 a day), `--limit 80` hands at most 80 mails to the provider in this run and
  leaves room for the day's transactional mail. Only mails that reach the provider count (sent,
  rejected by it, or not taken now); done, unsubscribed, filtered, in-flight and uncertain recipients
  never use a slot. The command prints `limit reached: <n> recipient(s) left for the next run` and
  exits 0; run it again the next day. With `--dry-run` it also prints what one limited run would
  send. `sendCampaign(ctx, input, { limit: 80 })` does the same and returns `remaining` (recipients
  past the cut that the next run would send to, counted like `planCampaign`'s `toSend`, one
  suppression lookup per address; `0` when the run reached the end of the list, `null` after a halt).
- **Re-runs are safe.** Recipients with an outcome are skipped; the command exits 1 while some have
  none yet (`retry later`, `in flight`): run the same command again. It also exits 1 for `uncertain`
  recipients (an interrupted send older than `uncertainClaimMs`) and names `--resend-uncertain`. `mailing.campaigns` pins the
  content by hash: other content under the same id is refused, so a changed campaign needs a new id.
- From a script (a bundled container, a list built from the database), call
  `runMailCli({ config, argv })` from `@softure-ai/mailing/cli`, or `sendCampaign(ctx, { campaign,
  recipients })` from `/server`, where `recipients` may be an async iterable.

### Test send: `softure-mail test`

```bash
softure-mail test                         # a short fixed mail, transactional
softure-mail test --kind newsletter       # the same as list mail: footer and unsubscribe headers
softure-mail test launch.md               # a campaign's content, as the campaign would send it
softure-mail test launch.md --preview     # print it, send nothing
```

It sends to `mailing({ testAddress })` and to no one else; without that option it refuses. A
campaign file is sent outside the ledger (nothing is registered or recorded), so it can be sent
again after every edit. `--kind` (an alias of `kindAliases` too) overrides the file's kind; list
mail opens the database for the suppression check, so an unsubscribed test address answers
`suppressed`. Without a database (`database: null`: a CI job or an operator machine with only the
provider key, `MAILING_UNSUBSCRIBE_SECRET` and the test address) the check is skipped, the list mail
goes out with its footer and RFC 8058 headers, and the output says so; without the secret it is still
refused. The bin loads the config with the database optional for `test` (and `dns`), so an unset or
empty `DATABASE_URL` reads as no database; an app script that loads its config itself wraps that
import in `withDatabaseOptional` from `@softure-ai/core`. The output masks the address and names the provider's failure with its HTTP status.
`--preview` prints what `previewMail` returns, like the campaign's dry run. The preview reads the
secret from `runMailCli({ env })`, a real send from `process.env`, as every send does.

`previewMail(config, mail, { env, idempotencyKey })` (`/server`, and `previewMail(mail)` in `/next`) is
the function behind both: `ok(message)` with exactly the `ProviderMessage` `sendMail` would hand the
provider, `{ error: "mailing.invalid_input", fields }`, or `{ error: "mailing.unavailable", cause:
"no_unsubscribe_secret" }` for list mail without the secret. It sends, logs and reads nothing: a
suppressed recipient's mail renders too. Its links work for `mail.to`; show them to that person
only, or pass the text through `redactUnsubscribeSignatures`. `maskAddress(address)` masks an
address the same way the commands do.

### Sender DNS check: `softure-mail dns`

```bash
softure-mail dns                                       # every sender domain in the config (and replyTo)
softure-mail dns --domain mail.example.com --spf-host send.mail.example.com
softure-mail dns --spf-host send.mail.example.com --resend-return-path \
  --dmarc-policy reject --dmarc-sp reject --dmarc-adkim s --dmarc-aspf s
softure-mail dns --google-workspace                    # gmail() or smtp() through Google Workspace
```

Without `--domain` it checks every distinct domain of `from` and `senders`, `from`'s first, one report each; the
REPLY and INBOUND checks belong to the first. With several domains, each `--spf-host` and `--return-path` counts for
the domain it sits under (`send.clients.example.net` for `clients.example.net`), and a host under none of them is an
error. It reports each check as `pass`, `warn` or `fail`, exiting 1 on any `fail`:

- **SPF**: one `v=spf1` record on the domain or each `--spf-host`; `+all` warns. Resend publishes SPF on
  `send.<domain>`. With `spfInclude` (`--spf-include <host>`) the record must include that host, else it fails as
  `missing-include`.
- **DKIM**: a non-empty `p=` at `<selector>._domainkey.<domain>`; selector `resend` unless `--dkim-selector` is given.
- **Google Workspace** (`gmail()`, or `smtp()` to `smtp.gmail.com`): `GOOGLE_WORKSPACE_DNS` (`--google-workspace`)
  sets the DKIM selector `google` and requires `include:_spf.google.com` in the domain's SPF record; `--dkim-selector`
  and `--spf-include` still win. Generate the DKIM key in the Admin console (Apps, Gmail, Authenticate email) and
  start authentication there, or the record is published and nothing signs with it.
- **DMARC**: `_dmarc.<domain>` or a parent domain's record; `p=none` warns: it only reports. With a required minimum
  (`expectDmarc: { policy, subdomainPolicy, adkim, aspf }`, or the `--dmarc-*` flags) a weaker record fails as
  `weak`: `p=quarantine` where `reject` is required, `adkim=r` (or no `adkim`) where `s` is required, `pct` under 100
  when a policy is required. A stricter record passes, so adding `rua=` or tightening a tag never turns it red. For
  an inherited record the domain's policy is `sp`, else `p`.
- **REPLY** (when `replyTo` is configured and `--domain` is not given, or with `--reply-to`; `replyTo` option of the
  function): the reply domain must have MX records that are not a null MX (`0 .`, "accepts no mail") and at most one
  SPF record. Without it replies bounce while every sender check is green.
- **PATH** (`returnPath: [{ host, targetDomain? }]`, `--return-path <host>`, `--resend-return-path`): each host must
  be a CNAME (to `targetDomain` or under it, when set) or have MX records. `resendReturnPath(domain)` (the flag) gives
  Resend's `send.<domain>` and `rsend.<domain>` with target `rmta.net`; a domain Resend set up with MX records on
  `send` and no `rsend` checks `--return-path send.<domain>` alone.
- **INBOUND** (`inbound: "cloudflare"`, `--inbound cloudflare`): Cloudflare Email Routing receives the reply-to
  domain's mail (else the checked domain's). Every MX record must be under `mx.cloudflare.net`
  (`unexpected-target` otherwise, `null-mx`, `missing`), and the domain must publish exactly one SPF record
  (`multiple`) that includes `_spf.mx.cloudflare.net` (`missing-include`) and ends in `-all` or `~all` (`weak`
  otherwise: `?all`, `+all`, a bare `all` or no `all` lets anyone send as the domain; the first `all` decides, and a
  `redirect=` is not followed). The report's `inbound` holds the MX and the SPF check, `[]` when not asked.

It cannot see whether the provider signs with the published key. The function takes `resolveTxt`, `resolveMx` and
`resolveCname` for tests; by default it asks the system resolver.

### Deliverability: `@softure-ai/mailing/deliverability`

Node only (the SMTP probe opens sockets). What happens after a send, for an app that cold-mails from its own domain:

```ts
import {
  ingestDmarcReport,
  verifyAddress,
  recordBounce,
  recordReply,
  recordComplaint,
  refreshDeliverability,
} from "@softure-ai/mailing/deliverability";

await ingestDmarcReport(ctx, attachmentBytes); // XML, .gz or .zip; { status: "stored" | "duplicate" } or an error code
await verifyAddress("office@example.org", { smtpProbe: { clientName: "mail.example.com", mailFrom: "probe@mail.example.com" } });
await recordBounce(ctx, { to, scope, type: "hard" }); // a hard bounce and a complaint also suppress the recipient
await recordReply(ctx, { to, scope });
await refreshDeliverability(ctx, { dns: GOOGLE_WORKSPACE_DNS, onDeliverabilityAlert });
```

- **DMARC aggregate reports** (`rua=`): `parseDmarcReport(bytes)` reads plain XML, gzip and ZIP (the first `.xml`
  entry, stored or deflated) into the reporter, report id, period, published policy and one record per source (IP,
  count, disposition, the evaluated DKIM and SPF results, header from, the raw auth results). It reads no DOCTYPE
  (no entity can expand) and caps the unpacked size (10 MB, `maxBytes`); errors are `mailing.report_unreadable`,
  `mailing.report_invalid` and `mailing.report_too_large`. `ingestDmarcReport` stores a report and its rows once per
  reporter and report id. The app feeds the attachment from wherever it gets it (a mailbox sync, an inbound
  webhook, a file). `getDmarcSummary(ctx, { from, to, domain? })` answers per UTC day the messages, the passed ones,
  the pass rate and the failing sources, most messages first.
- **Blocklists**: `checkBlocklists({ ips, domains, blocklists?, cache? })` asks Spamhaus ZEN (IPs), Spamhaus DBL and
  SURBL (domains) by default (`DEFAULT_BLOCKLISTS`; pass your own list, a Spamhaus DQS zone for example). Each list's
  test entry is asked first through the same resolver: a list that answers it with a refusal
  (`127.255.255.x`, SURBL's `127.0.0.1`, an answer outside `127.0.0.0/8`) or not at all makes every target `unknown`,
  never `clean`. Spamhaus refuses public resolvers (8.8.8.8, 1.1.1.1): run it where the system resolver is your own.
  `createBlocklistCache({ ttlMs })` keeps trusted answers; an `unknown` one is never kept.
- **Address verification**: `verifyAddress(address, options)` answers `deliverable`, `undeliverable`, `risky` or
  `unknown` with a finding: `syntax`, `placeholder` (a sample address from a page template, decided without DNS),
  `null-mx`, `no-mail-server` (no MX and no A or AAAA), `disposable` (`DEFAULT_DISPOSABLE_DOMAINS` or
  `disposableDomains`), `role` (`risky`: a data-protection, technical or no-reply mailbox such as `iod@`, `rodo@`,
  `abuse@`, `noreply@`; the probe skips it), `dns-error`, `mail-server` (MX found, not probed), and with
  `smtpProbe` `mailbox-accepted`, `mailbox-rejected`, `catch-all` (a random address was accepted too), `temporary`
  (4xx, greylisting) or `probe-failed`. A DNS or SMTP hiccup is `unknown`, never `undeliverable`. The probe says
  EHLO, MAIL FROM and RCPT TO, never DATA; many hosts block port 25, so it is off unless `smtpProbe` is passed.
- **Role and placeholder addresses**: `isRoleAddress(address, { roleLocalParts? })` and
  `isPlaceholderAddress(address, { placeholderLocalParts?, placeholderDomains? })` answer from the text alone, so an
  app can rank several addresses of one business and prefer a person's or the generic contact address (`info@`,
  `contact@`, `office@` are not role addresses). The local part matches in any case and without a `+tag`. Each option
  replaces its default list (`DEFAULT_ROLE_LOCAL_PARTS`, `DEFAULT_PLACEHOLDER_LOCAL_PARTS`,
  `DEFAULT_PLACEHOLDER_DOMAINS`; spread a default to extend it) and `verifyAddress` takes the same options. RFC 2606
  domains (`example.org`) are not placeholders by default.
- **Rates**: the ledger stores each delivery's recipient provider group (`gmail`, `outlook`, `icloud`, `yahoo`,
  `free-mail`, `own` for the app's sender domains, `other`; `mailing({ recipientGroups })` replaces the map, spread
  `DEFAULT_RECIPIENT_GROUPS` to extend it). The app reports `recordBounce` (`hard` / `soft`), `recordReply` and
  `recordComplaint` with the delivery's scope; each counts once per kind, scope and recipient. A hard bounce and a
  complaint also suppress the recipient (`suppress: false` to skip). `getDeliverabilityCounts(ctx, { from, to })`
  answers sends, bounces, replies and complaints per local day and group; `getRates` divides them by the sends.
- **Grades**: `DEFAULT_DELIVERABILITY_THRESHOLDS`: bounces warn at 2% and are bad at 5%, complaints warn at 0.1% and
  are bad at 0.3% (Google's limits), replies warn under 1% (never bad), the DMARC pass rate warns under 98% and is bad
  under 90%; below `minSample` (50 sends or messages) a grade is `n/a`.
- **Refresh**: `refreshDeliverability(ctx, options)` checks every sender domain's DNS (`checkSenderDns` with
  `options.dns`), the blocklists (a `listed` or `clean` answer is reused for `blocklistTtlMs`, 6 hours), the rates of
  the last `windowDays` (7) per group and in total, and the DMARC pass rate per domain, and stores each as a check
  (`ok`, `warn`, `bad`, `n/a`, `unknown`; `listDeliverabilityChecks`). A check that turns `bad` calls
  `onDeliverabilityAlert(alert, ctx)` once, before anything is stored, so a failing hook fails the run and the next
  run alerts again. Checks of a domain no longer sent from are dropped.
- **Schedule**: `jobs({ schedules: { ...deliverabilityJobSchedules } })` (every 6 hours) with
  `handlers: { [DELIVERABILITY_QUEUE]: defineDeliverabilityJobHandler(options) }` from `@softure-ai/mailing/jobs`.
- **Admin section**: `getDeliverabilityHealth(ctx, messages)` and `<DeliverabilityHealth rows messages />` from
  `@softure-ai/mailing/next` render the stored checks, the worst first, in the module's copy
  (`messages.deliverability`).

### One-to-one mail from a mailbox: `queueOutreach`

Mail one person at a time from a real account (a salesperson's Google Workspace mailbox), as a person would: a few
mails a day inside working hours, follow-ups in the same conversation, replies read back and matched to the message
they answer. A mailbox is a named account with its own provider; one with `pacing` takes one-to-one mail, one with a
`reader` has its replies read.

```ts
import { gmail, gmailReader, mailing } from "@softure-ai/mailing";

mailing({
  from: "App <hello@mail.example.com>",
  provider: resend(),
  mailboxes: {
    ann: {
      from: "Ann Smith <ann@example.com>",
      provider: gmail({ getAccessToken: () => getConnectionToken("ann"), readSent: true }),
      reader: gmailReader({ getAccessToken: () => getConnectionToken("ann") }),
      pacing: { timeZone: "Europe/Warsaw", window: { start: "09:00", end: "15:00" }, dailyCap: 30 },
    },
  },
  outreach: { cooldownDays: 90, onReply: markLeadReplied },
}),
```

- **Mailboxes.** `mailboxes.<id>` is `{ from, provider, reader?, pacing? }`; ids are named like senders. Any mail
  can go out through one with `sendMail(ctx, { mailbox: "ann", ... })` (provider and sender both come from the
  mailbox; `mailbox` together with `sender` is refused). A mail with `threadId` goes into that provider conversation:
  `gmail()` sends it through the JSON endpoint with the thread, `fakeMailProvider({ threads: true })` echoes one.
  `SentMail` answers `threadId` and, with `gmail({ readSent: true })`, the `messageId` Gmail actually used (it
  replaces the one sent), read back with the `gmail.metadata` or `gmail.readonly` scope.
- **Lost sends.** A provider with `findSent` (`gmail({ readSent: true })` searches Sent for the `X-Entity-Ref-ID`
  of the idempotency key among mail to the recipient since the claim, at most `GMAIL_FIND_SENT_MAX` candidates) is
  asked before `deliverOnce` retakes a claim that was already tried, so a send that went out before a crash is
  recorded, not sent again; an unknown answer leaves the claim as it was.
- **Pacing.** `pacing` is `{ timeZone, window: { start, end, days }, dailyCap, warmup, minGapMinutes, holidays }`: the
  local window (default 09:00 to 16:00, Monday to Friday), mails a day once warm (1 to 2,000, first mails and follow-ups
  together), the warm-up by days since the mailbox's first one-to-one send (`DEFAULT_WARMUP`: 5 a day for 3 days,
  10 until day 7, 20 until day 14; `[]` for a warm account) and the minimum gap (default 3 minutes). The day's sends
  fall on seeded, irregular slots across the window, the same for every run of that day; `minGapMinutes` also holds
  between two real sends, so a backlog of passed slots (messages queued late, a worker that was down) leaves at that
  pace, not one per run. `holidays` (default `[]`)
  lists `YYYY-MM-DD` days local to `timeZone` with no one-to-one mail at all, public holidays and one-off days off
  alike; it takes the same list as `@softure-ai/drafts` `workingDays.holidays`, so an app keeps one calendar. The
  warm-up's day count goes on through them.
- **Pacing at run time.** When the owner edits a mailbox's hours, weekdays or limit at run time (one per campaign,
  say), `outreach.resolvePacing(mailbox, ctx)` answers the pacing of each run (the same shape, parsed the same way;
  `null` keeps the static one), and `dispatchOutreach(ctx, { mailbox, pacing })` and
  `getOutreachBudget(ctx, mailbox, { pacing })` take one for a single call. The cap and the warm-up stay counted per
  mailbox id, since the account's reputation is shared. A mailbox still needs a static `pacing` to take one-to-one
  mail; an invalid run-time pacing throws, naming the mailbox.
- **Queue.** `queueOutreach(ctx, { mailbox, scope, to, subject, text, html?, ownerId?, notBefore?, from? })` stores
  the message (the content stays in `mailing.outreach_messages` until it is sent) and answers its id. `scope` says what
  it is about, unique per recipient (`mailing.duplicate` otherwise). A suppressed recipient is refused
  (`mailing.suppressed`), and so is a first message to someone who got one within `outreach.cooldownDays`
  (`mailing.recently_contacted`; 0 turns it off). A follow-up names the message it continues: `{ follows: id, scope,
  text }` goes to the same recipient from the same mailbox, with `Re: ` and the first subject unless given, after
  that message was sent, and is skipped (`skipIfReplied`, default true) once its conversation got a reply, an opt-out
  or a bounce (an auto-reply does not count). `cancelOutreach(ctx, id)` cancels a queued message; the next dispatch
  cancels its queued follow-ups. `from` sends the message as another sender of the same account, e.g. a campaign's
  alias `Ann at Acme <ann.acme@example.com>`: it must sit on the domain of the mailbox's `from` (else
  `mailing.invalid_input`), the account must be allowed to send as it (a Gmail "Send mail as" alias), and a follow-up
  keeps its first message's sender. One-to-one mail carries no list footer: the app writes its own line on how to opt
  out.
- **Answer a reply.** People often answer from another address than the one written to (a general mailbox was
  written to, a person answers). `queueOutreach(ctx, { mailbox, answers: replyId, scope, text })` (the `replyId` of
  `onReply`) goes to the address that reply came from, in the reply's conversation after the message it matched, with
  `In-Reply-To` on the reply's own `Message-ID` and `References` on the chain plus it; `Re: ` and the first subject
  unless given, the first message's sender unless `from` says otherwise. Not together with `follows`; a `to` other
  than the reply's sender is `mailing.invalid_input`, and so is a reply stored before migration 0011 (no sender kept).
  The reply's sender and the conversation's first recipient must both not be suppressed, when queued and when sent.
  `skipIfReplied` skips the answer only on a reply, opt-out or bounce stored after the one it answers.
- **Dispatch.** `dispatchOutreach(ctx, { mailbox? })` sends at most one due message per mailbox and run, under a lock
  per mailbox, through `deliverOnce` (scope `outreach:<scope>`), so a run that dies mid-send never sends twice. A
  follow-up goes into the first message's thread with `In-Reply-To` and `References` on its stored `Message-ID`.
  `mailing.unavailable` and rate limits back off (Retry-After when given), a refused or over-quota mailbox halts for
  the run and keeps the attempt, a rejected address ends the message. `getOutreachBudget(ctx, mailbox)` answers the
  day's cap, sends, what is due now and what waits; on a day off `dayCap` is 0 and `dayOff` says why (`"weekday"`
  outside `window.days`, `"holiday"`).
- **Replies.** `syncOutreachReplies(ctx, { mailbox? })` (`@softure-ai/mailing/jobs`) reads each reader's changes
  from a cursor kept in `@softure-ai/jobs`' sync state (the first run only stores where to start). An expired
  cursor (the worker was down longer than the provider keeps its history) moves to now after reading what was
  received since the last read, from an hour before it, with the reader's `listReceivedSince`; replies already
  stored are skipped. It reports `gap` only when the reader cannot list by time or its list was cut short. A message
  from someone else in a one-to-one conversation (by thread, by a quoted `Message-ID`, or a new mail from an address
  we wrote to: the latest message sent to that recipient key before it arrived) is stored once in `mailing.outreach_replies` with its text without the quoted part and
  its kind: `reply`, `auto-reply`, `bounce` or `opt-out`. Rules decide the kind (`classifyReply`, with
  `DEFAULT_OPT_OUT_PATTERNS` plus `outreach.optOutPatterns`, `DEFAULT_QUOTE_MARKERS` plus `outreach.quoteMarkers`),
  or the app's `outreach.classifyReply` (an LLM, say), which gets the rules' guess. The own text (`stripQuotedText`)
  is everything the sender wrote, above, between or below quoted lines; a marker followed by a quote (also one
  wrapped over up to three lines) is an attribution, a marker followed by unquoted text starts a forwarded original
  and ends the own text. A delivery delay notice (`isDelayNotice`: `Action: delayed`, or a delay subject) is an
  `auto-reply`, not a bounce. An opt-out suppresses the recipient (source `reply`), a bounce too (source `bounce`). `outreach.onReply(event, ctx)` runs for every new
  reply in the transaction that stores it; a throw leaves the cursor where it was, so the next run tries again.
- **Jobs.** Two handlers run it from the worker; schedule them like any other queue:

```ts
// softure.config.ts
jobs({ schedules: { "mail.outreach": { every: "1m" }, "mail.outreach-replies": { every: "5m" } } }),

// src/jobs/handlers.ts
import { defineOutreachDispatchHandler, defineOutreachSyncHandler } from "@softure-ai/mailing/jobs";

export const handlers: JobHandlers = {
  "mail.outreach": defineOutreachDispatchHandler(),
  "mail.outreach-replies": defineOutreachSyncHandler(),
};
```

- **Readers.** `gmailReader({ getAccessToken, replaceRejectedToken?, userId?, labelIds?, apiUrl?, fetch? })` reads the
  history of its labels (default `["INBOX"]`, scope `gmail.readonly`), up to `GMAIL_HISTORY_MAX_PAGES` pages a run
  (then `hasMore`, the next run carries on); after an expired point it lists the same labels' messages since a time
  (`users.messages.list`, the newest `GMAIL_HISTORY_MAX_PAGES` pages). Give `labelIds: ["INBOX", "SPAM"]` (plus the
  label a filter archives to) so a reply filed as spam, often an opt-out, is read too: one cursor serves every label,
  each message is listed once, and mail outside our conversations is skipped as before. `labelId` is a deprecated
  alias for one label. Another provider implements `MailboxReader` (`getCursor`, `listChanges`, `getMessage`, and
  optionally `listReceivedSince`); `fakeMailboxReader()` (`/testing`) delivers messages in tests (`listsReceived:
  false` for a reader without the list by time).
- **Personal data.** The queue keeps the address and the content to send later; replies keep their text and their
  sender's address. `exportOutreachRecipient(ctx, address)` answers both for an access request, with the replies the
  address sent to someone else's message under `replies`; `eraseOutreachRecipient(ctx, address)` deletes the address's
  messages, follow-ups and replies, and the replies it sent with the answers to them (section 11).
- **Admin page.** `MailingPage` (`/next`, section 4) shows, per mailbox with `pacing` or a `reader`, today's cap,
  sends, what is due now and what waits, and the last reply sync with its outcome (every sync stores it in
  `mailing.outreach_syncs`; a sync that found its point expired is flagged until the next gap replaces it); the queue
  newest first with a status filter (`?status=queued`) and Cancel for a queued message (`cancelOutreachAction`); the
  latest replies with their kind and the first 200 characters; and the deliverability checks. The reads are
  `getOutreachOverview`, `listOutreachQueue` and `listOutreachReplies` (`/server`).

## 2. Installation

```bash
npm install @softure-ai/mailing @softure-ai/core @softure-ai/db @softure-ai/ui drizzle-orm
```

Peer dependencies: `drizzle-orm`, `next` and `react` for the `/next` adapter, and `@softure-ai/jobs` (optional)
for the `/jobs` entry (`npm install @softure-ai/jobs`). The module needs a
database (its suppression list). The `/testing` entry imports `node:fs`.

## 3. Configuration

```ts
import { mailing, resend } from "@softure-ai/mailing";

// in defineSoftureConfig({ modules: [...] }):
mailing({
  from: "Plan <hello@mail.example.com>",
  replyTo: "support@example.com",
  provider: resend(),
}),
```

| Option | Type | Default | Meaning |
| --- | --- | --- | --- |
| `from` | `string` | required | `addr` or `Name <addr>` (no commas, semicolons or quotes in the name). Must be on the domain the provider signs (DKIM); with DMARC `adkim=s` exactly that subdomain. |
| `senders` | `Record<string, string>` | none | Named extra senders a mail picks with `sender`, e.g. `{ alerts: "App <alerts@example.com>" }`. Names: a letter, then letters, digits, `_` or `-`, at most 32 characters. Each value is checked like `from` and must be on a domain the provider signs. |
| `replyTo` | `string` | none | One address for replies; may be on another domain (DMARC does not check it). |
| `provider` | `MailProvider` | required | `resend()`, `gmail()`, `smtp()`, `fakeMailProvider()` or your own adapter. |
| `timeoutMs` | `number` | `10000` | 1000 to 60000. |
| `onUnsubscribed` | `(event, ctx) => Promise<void>` | — | Runs on every verified unsubscribe, in its transaction (section 10). |
| `legacyUnsubscribe` | `{ params, verify }` | — | Verifies unsubscribe links the app sent before it adopted the module (section 10). |
| `oneClickInvalidLinkStatus` | `200 \| 400` | `400` | What the one-click route answers for a link that does not verify. `200` gives no oracle on whether a token is live; a failure still answers 500, and the page still shows its message. |
| `filterCampaignRecipient` | `(recipient, ctx) => Promise<boolean>` | — | Decides per recipient whether a campaign goes to them (section 1, Campaigns). |
| `listCampaignRecipients` | `(campaign, ctx) => Iterable<string> \| AsyncIterable<string> \| Promise<Iterable<string>>` | — | Lists a campaign's recipients from the app's data; `softure-mail campaign` uses it without `--recipients` (section 1, Campaigns). |
| `maxAttempts` | `number \| null` | `5` | Claims before `mailing.unavailable` closes a delivery as rejected, 1 to 100; `null` never closes it (section 1, Retries). |
| `staleClaimMs` | `number` | `900000` (15 min) | How long a delivery claim may stay open before another sender takes it over. 1 minute to 23 hours. |
| `uncertainClaimMs` | `number` | `82800000` (23 h) | How old a claim may get before it waits for an operator (`uncertain`). More than `staleClaimMs`, at most 30 days; keep it under the provider's idempotency window. |
| `testAddress` | `string` | none | The only address `softure-mail test` sends to (section 1, Test send). |
| `kindAliases` | `Record<string, string>` | none | Alias to kind for campaign files and `softure-mail test --kind`, e.g. `{ news: "newsletter" }`. Kebab-case on both sides; an alias never names a kind another alias points at. |
| `attachments` | `{ maxCount?, maxTotalBytes?, contentTypes? }` | `10`, `28000000`, `DEFAULT_ATTACHMENT_CONTENT_TYPES` | Limits on a mail's attachments: files 1 to 100; raw bytes in all, at most 28,000,000 (about 37.3 MB base64); the allowed content types, replacing the default list (section 1, Attachments). |
| `mailboxes` | `Record<string, { from, provider, reader?, pacing? }>` | none | Named sending accounts with their own provider, for `sendMail({ mailbox })` and one-to-one mail (section 1, One-to-one mail). |
| `outreach` | `{ cooldownDays?, quoteMarkers?, optOutPatterns?, classifyReply?, onReply? }` | `90`, `[]`, `[]` | One-to-one mail: days before a recipient may get another first mail (0 to 3650), extra quote markers and opt-out patterns, the app's reply classifier and its hook (section 1, One-to-one mail). |
| `panelRole` | `string` | `admin` | The auth role that may open the admin page and cancel queued one-to-one mail (section 4). |
| `panelGuard` | `{ requireRole, authorizeRole }` | none | The role check from `@softure-ai/auth/next`; without it the admin page is not found and its action refuses (section 4). |
| `recipientGroups` | `Record<string, string[]>` | `DEFAULT_RECIPIENT_GROUPS` | The recipient's provider groups by domain, stored with every delivery for the deliverability rates; replaces the defaults (spread them to extend). `own` (the sender domains) and `other` are the module's; a group name is kebab-case, at most 32 characters. |
| `routes` | `{ unsubscribe?, oneClick?, panel? }` | `/unsubscribe`, `/api/mailing/unsubscribe`, `/admin/mailing` | Where you mount the pages and the route; links are built on `appOrigin` plus these paths. |

**Providers:**

| Provider | Import | Sends through | Runtimes | Idempotency | DNS check |
| --- | --- | --- | --- | --- | --- |
| `resend()` | `@softure-ai/mailing` | Resend's HTTP API with `RESEND_API_KEY` | Node, Workers | Resend keeps the key 24 hours, plus the ledger | `softure-mail dns --resend-return-path` (selector `resend`) |
| `gmail()` | `@softure-ai/mailing` | Gmail API `users.messages.send`, an OAuth token of the sending account | Node, Workers | the ledger only | `softure-mail dns --google-workspace` |
| `smtp()` | `@softure-ai/mailing/smtp` | any SMTP server (e.g. `smtp.gmail.com`) with a user and password | Node only (`node:tls`) | the ledger only | `--google-workspace` for Google, else the provider's selector and `--spf-include` |
| `fakeMailProvider()` | `@softure-ai/mailing/testing` | memory, a file or a URL | Node, Workers | — | — |

`resend({ apiKey?, endpoint?, fetch?, userAgent? })`: without `apiKey` it reads `RESEND_API_KEY` on every send,
so the configuration loads at build time without the secret. Every send carries `User-Agent: softure-ai-mailing`
(`RESEND_USER_AGENT`), or `userAgent`: Resend refuses a request without one, and Workers' `fetch` adds none.

**`gmail()`: from the app's own Google account.** The mail is uploaded whole (`message/rfc822`, up to 35 MB) with
an access token of the sending account (scope `https://www.googleapis.com/auth/gmail.send`). Take the token from a
`@softure-ai/connections` OAuth connection; mailing does not import connections, the two callbacks are shaped like
its results:

```ts
import { gmail, mailing } from "@softure-ai/mailing";
import { getAccessToken, replaceRejectedToken } from "@softure-ai/connections/server";

mailing({
  from: "Sales <sales@example.com>",
  provider: gmail({
    getAccessToken: async () => getAccessToken(await getContext(), { provider: "google" }),
    replaceRejectedToken: async (rejectedToken) => replaceRejectedToken(await getContext(), { provider: "google", rejectedToken }),
  }),
}),
```

Options: `getAccessToken` (required), `replaceRejectedToken` (a 401 gets one refresh and one retry; without it a 401
is refused), `userId` (default `me`), `endpoint`, `fetch`. Gmail sets `From` to the account or one of its verified
send-as aliases, so `from` must be one of them. It also replaces the `Message-ID`: keep the id `gmail()` answers
(Gmail's message id). A mail with an idempotency key carries `X-Entity-Ref-ID: <getEntityRefId(key)>`, which Gmail
keeps, so a send whose outcome was lost is found in the sent folder by that header. Answers:

| Gmail answers | Outcome |
| --- | --- |
| 200 with an id | `sent` (Gmail's message id) |
| token `connections.reconnect_required`, `not_connected` or any other code | `refused` (log line with the code) |
| token `connections.refresh_failed` or `refresh_in_progress` | `unavailable` |
| 401 (after the one retry), 403 other than the reasons below | `refused` |
| 403 `dailyLimitExceeded` or `quotaExceeded` (the Cloud project's quota) | `quota_exceeded` |
| 403 `rateLimitExceeded` or `userRateLimitExceeded` | `unavailable` |
| 429 with a retry time under an hour (`Retry-After`, or `Retry after <time>` in the message) | `unavailable`, `retryAfterSeconds` |
| 429 with a retry time an hour or more away: the daily sending limit (`GMAIL_DAILY_LIMIT_RETRY_SECONDS`) | `quota_exceeded`, `retryAfterSeconds` |
| 408, 5xx | `unavailable` |
| any other 4xx | `rejected` |

**`smtp()`: any SMTP server.** Node only, so it has its own entry:

```ts
import { mailing } from "@softure-ai/mailing";
import { smtp } from "@softure-ai/mailing/smtp";

mailing({
  from: "Sales <sales@example.com>",
  provider: smtp({ host: "smtp.gmail.com", tls: "starttls" }), // SMTP_USER and SMTP_PASSWORD from the environment
  timeoutMs: 30000,
}),
```

| Option | Default | Meaning |
| --- | --- | --- |
| `host` | required | The server, e.g. `smtp.gmail.com`. |
| `tls` | `starttls` | `starttls`: plain, then STARTTLS before anything else (a server that does not offer it never gets the password: `unavailable`). `implicit`: TLS from the first byte. |
| `port` | `587` (`starttls`), `465` (`implicit`) | |
| `user`, `password` | `SMTP_USER`, `SMTP_PASSWORD`, read on every send | For Google an app password, or the Workspace SMTP relay's credentials. Missing: `unavailable` and a log line naming the variable. |
| `connectionTimeoutMs` | `10000` | How long connecting, and then each reply, may take. Keep `mailing({ timeoutMs })` above the whole exchange (about five round trips plus the upload). |
| `preferIpv4` | `false` | Connect over IPv4 only, where the IPv6 route is broken or blocked. |
| `ca` | Node's list | Extra certificate authorities (PEM), added to Node's own. |
| `clientName` | `localhost` | The EHLO name. |

One connection per mail, `AUTH PLAIN` (else `LOGIN`), a non-ASCII address only where the server offers `SMTPUTF8`.
The sent id is the `Message-ID` the module wrote (derived from the idempotency key, so a retried mail carries the
same one). Replies are read by code only, and the log line carries the code, the enhanced code and the stage:

| SMTP answers | Outcome |
| --- | --- |
| enhanced code `5.4.5` (Gmail: `550 5.4.5 Daily user sending limit exceeded`) | `quota_exceeded` |
| 530, 534, 535, 538 (authentication) | `refused` |
| 421 and every other 4xx | `unavailable` |
| 5xx before the recipient (greeting, EHLO, STARTTLS, AUTH, `MAIL FROM`): the sender or the connection | `refused` |
| 5xx at `RCPT TO`, `DATA` or the message | `rejected` |
| connection refused, TLS failure, timeout, closed connection | `unavailable` |

Both build the message with `buildMimeMessage` (exported from `"."`): quoted-printable text and HTML
(`multipart/alternative`), attachments in `multipart/mixed`, RFC 2047 encoded subject and names, and the extra headers
(the list-unsubscribe headers among them) as they are. Neither has an idempotency key of its own: send through
`deliverOnce`, jobs or campaigns, whose ledger keeps a mail from going out twice.

**Your own provider:**

```ts
const provider: MailProvider = {
  name: "postmark",
  async send(message, { signal }) {
    const response = await fetch(URL, { method: "POST", body: toBody(message), signal });
    if (response.ok) return { status: "sent", id: (await response.json()).MessageID };
    const httpStatus = response.status;
    if (httpStatus === 401 || httpStatus === 403) return { status: "refused", httpStatus };
    if (httpStatus === 429) return { status: "unavailable", httpStatus }; // or "quota_exceeded" for a spent quota
    return { status: httpStatus >= 500 ? "unavailable" : "rejected", httpStatus };
  },
};
```

A provider receives a validated `ProviderMessage` (`from`, `to`, `replyTo`, `subject`, `text`, `html`,
`headers`, `idempotencyKey`, nulls for what is absent; `attachments` only when the mail has some and the provider
declares `supportsAttachments: true`) and answers `sent` with an id, or `rejected`
(this mail), `refused` (the account or key), `quota_exceeded` (the account's quota) or `unavailable`
(try later), each with an optional `httpStatus`. A throw or anything else reads as `unavailable`.

## 4. Mounting

Two files, one line each:

```ts
// app/unsubscribe/page.tsx
export { UnsubscribePage as default } from "@softure-ai/mailing/next";
```

```ts
// app/api/mailing/unsubscribe/route.ts
export { getUnsubscribeRoute as GET, postUnsubscribeRoute as POST } from "@softure-ai/mailing/next";
```

**The app's look.** `createUnsubscribePage({ classNames, unstyled, Layout })` gives the same page
with the app's classes on its slots (`root`, the `main` wrapper; `card`; `form`; `submit`), or with
its own layout around the copy and the form (the `root` and `card` classes then do not apply; the
`referrer` policy tag is kept):

```tsx
// app/unsubscribe/page.tsx
import { createUnsubscribePage, type UnsubscribeLayoutProps } from "@softure-ai/mailing/next";

function AppShell({ title, lead, children }: UnsubscribeLayoutProps) {
  return (
    <SiteFrame>
      <h1>{title}</h1>
      <p>{lead}</p>
      {children}
    </SiteFrame>
  );
}

export default createUnsubscribePage({ Layout: AppShell, classNames: { submit: "w-full" } });
```

**The token stays out of request lines.** The page's form posts the link in hidden fields to the
route's bare path (`routes.oneClick`), which records it as a `page` opt-out and answers with a 303
to the page's outcome (`?status=done`, `invalid` or `failed`). The route tells the two callers
apart by where the link is: in the URL, a mail client's one-click POST; only in a URL-encoded body
(at most 8 KiB), the page's form. With JavaScript the page also takes the link out of the address
bar once loaded (`history.replaceState`), so it does not stay in the tab's history. The page sets
`<meta name="referrer" content="same-origin">`, so no other site sees it in a `Referer`.
`unsubscribeAction` stays exported for an app's own form, but a server action posts to the page's
URL, query included: prefer posting to the route as the package page does.

Both must stay public: keep them out of the auth guard's `protect` list. The route has no per-IP
rate limit on purpose: mail providers post from a few shared addresses that act for millions of
people, so a bucket would refuse real unsubscribes; the signature is checked before any database
access and the only write is an idempotent insert. Behind a proxy that logs failed requests with
their query, a 500 puts the link in that log; it is the one place it can appear.

Call `sendMail` from server actions, route handlers (`/next`) or scripts and other modules
(`/server`, with `{ config }` or `{ config, db }`).

**The admin page** of one-to-one mail and deliverability is one more line, behind the app's role check:

```ts
// softure.config.ts
import { authorizeRole, requireRole } from "@softure-ai/auth/next";
mailing({ ..., panelRole: "admin", panelGuard: { requireRole, authorizeRole } }),
```

```ts
// app/admin/mailing/page.tsx
export { MailingPage as default } from "@softure-ai/mailing/next";
```

Without `panelGuard` the page is not found and `cancelOutreachAction` refuses every caller (`auth.forbidden`); with
it, anyone without `panelRole` (default `admin`) gets "not found" too. The page is `routes.panel` (default
`/admin/mailing`). An app with its own admin shell composes the parts: `getOutreachOverview`, `listOutreachQueue` and
`listOutreachReplies` (`/server`), `toOutreachPanelData` and `OutreachPanel` (with `classNames` on its slots or
`unstyled`), `getDeliverabilityHealth` and `DeliverabilityHealth`.

## 5. Migrations and tables

Schema `mailing`, applied by `softure migrate`:

| Migration | Table | What it holds |
| --- | --- | --- |
| `0001_create_suppressions.sql` | `mailing.suppressions` | `recipient_key` (primary key, 43-character base64url), `source` (`one-click`, `page`, `operator`), `created_at`. One row per address, the first opt-out kept. |
| `0002_create_campaigns_and_deliveries.sql` | `mailing.campaigns` | `id` (kebab-case), `kind` (never `transactional`), `subject`, `content_hash` (sha256 of kind, subject and bodies), `created_at`. |
| | `mailing.deliveries` | primary key (`scope`, `recipient_key`), `kind`, `campaign_id` (then `scope` is `campaign:<id>`), `status` (`pending`, `claimed`, `sent`, `rejected`), `attempts`, `claimed_at`, `finished_at`, `provider_message_id` (exactly when sent; see `0004`), `reason` (exactly when rejected). |
| `0003_add_delivery_provider_status.sql` | `mailing.deliveries` | `provider_status` (the HTTP status of the last failed or released answer, 100 to 599, else null); `attempts` may be 0 on a `pending` row (a halt gave its attempt back). |
| `0004_allow_imported_deliveries.sql` | `mailing.deliveries` | `imported_at` (set by `importDeliveries`, only on `sent`/`rejected` rows); `provider_message_id` only on `sent` rows, and required there unless the row was imported. |
| `0005_add_sql_surface.sql` | functions and views | the SQL surface below. |
| `0006_drop_address_key_functions.sql` | functions | drops `mailing.recipient_key`, `mailing.is_suppressed` and `mailing.was_delivered`: the recipient key needs `SOFTURE_EMAIL_KEY_SECRET`, which SQL does not have. Rows written before keep their old keys and match no address. |
| `0007_create_deliverability.sql` | `mailing.deliveries` | `recipient_group` (the recipient's provider group at the claim; null for older and imported rows). |
| | `mailing.dmarc_reports` | primary key (`org_name`, `report_id`), `domain`, `begin_at`, `end_at`, `policy`, `received_at`. |
| | `mailing.dmarc_records` | primary key (`org_name`, `report_id`, `row_index`), `source_ip`, `message_count`, `disposition`, `dkim`, `spf`, `passed`, `header_from`. |
| | `mailing.deliverability_events` | primary key (`kind`, `scope`, `recipient_key`), `kind` (`bounce`, `reply`, `complaint`), `recipient_group`, `bounce_type` (`hard`, `soft`, only for a bounce), `occurred_at`, `created_at`. |
| | `mailing.deliverability_checks` | `check_id` (primary key: `dns:<domain>:<record>`, `blocklist:<list>:<target>`, `rate:<group>:<rate>`, `dmarc:<domain>:pass-rate`), `status`, `finding`, `value`, `sample`, `checked_at`, `changed_at`. |
| `0008_create_outreach.sql` | `mailing.outreach_messages` | the one-to-one queue: `id`, `mailbox`, `scope` (unique with `recipient_key`), `recipient_key`, `to_address`, `owner_id`, `subject`, `text_body`, `html_body`, `follows_id` (the message it follows up, cascading), `skip_if_replied`, `status` (`queued`, `claimed`, `sent`, `rejected`, `skipped`, `cancelled`), `attempts`, `not_before`, `claimed_at`, `sent_at`, `sent_on` (the mailbox's local date), `provider_message_id`, `provider_thread_id`, `rfc_message_id`, `reason`, `created_at`. |
| | `mailing.outreach_replies` | `id`, `mailbox`, `provider_message_id` (unique per mailbox), `message_id` (the one-to-one message, cascading), `kind` (`reply`, `auto-reply`, `bounce`, `opt-out`), `received_at`, `text_body` (without the quoted part), `created_at`. |
| | `mailing.suppressions` | `source` also takes `reply` (an opt-out in a reply) and `bounce`. |
| `0009_create_outreach_syncs.sql` | `mailing.outreach_syncs` | the last reply sync per mailbox, for the admin page: `mailbox` (primary key), `synced_at`, `outcome` (`started`, `ok`, `gap`, `unavailable`, `refused`), `gap_at` (the last sync that found its point expired). No personal data. |
| `0010_add_outreach_from_address.sql` | `mailing.outreach_messages` | `from_address` (the message's own sender, `queueOutreach({ from })`; null for the mailbox's `from`). |
| `0011_add_outreach_answers.sql` | `mailing.outreach_replies` | `from_address` (the reply's sender, lowercase), `rfc_message_id` (its own `Message-ID`); null for older rows. |
| | `mailing.outreach_messages` | `answers_id` (the reply it answers, `queueOutreach({ answers })`, cascading; only with `follows_id`). |

**SQL for the app's own queries.** Reports and recipient selections read these views, never the tables,
so a later change to the tables does not silently break them. SQL cannot compute a recipient key (the
secret stays on the app server, and `0006` dropped the functions that keyed an address in SQL), so the
app passes keys from `getRecipientKey`:

| Name | What it gives |
| --- | --- |
| view `mailing.delivery_outcomes` | `scope`, `recipient_key`, `kind`, `campaign_id`, `status` (`pending`, `claimed`, `sent`, `rejected`), `attempts`, `claimed_at`, `finished_at`, `imported_at` |
| view `mailing.suppressed_recipients` | `recipient_key`, `source` (`one-click`, `page`, `operator`, `reply`, `bounce`), `created_at` |

```ts
// trials ending this week that were not told yet and did not unsubscribe
const keyed = candidates.map((row) => ({ ...row, key: getRecipientKey(row.email) }));
const { rows } = await db.query(
  `select recipient_key from mailing.suppressed_recipients where recipient_key = any($1)
   union select recipient_key from mailing.delivery_outcomes
   where scope = 'billing.trial-ending:' || $2 and status = 'sent' and recipient_key = any($1)`,
  [keyed.map((row) => row.key), subscriptionId],
);
```

For a suppression check alone, `findSuppressedAddresses(ctx, addresses)` does this in one call.
The views are granted like the tables (the app role reads them).

The health check (`checkMailingTables`) runs `select 1 from mailing.<table> limit 0` for the suppressions, the
campaigns, the deliveries, the deliverability tables and the one-to-one tables (sync state included).

## 6. Environment variables

| Variable | Required | What it does |
| --- | --- | --- |
| `RESEND_API_KEY` | with `resend()` and no `apiKey` | Resend API key. Missing at send time: `unavailable` and a log line naming the variable. |
| `SMTP_USER` | with `smtp()` and no `user` | The SMTP login, read on every send. Missing: `unavailable` and a log line naming the variable. |
| `SMTP_PASSWORD` | with `smtp()` and no `password` | The SMTP password (for Google an app password), read on every send. Missing: `unavailable` and a log line naming the variable. |
| `SOFTURE_EMAIL_KEY_SECRET` | to key a recipient: list mail, the delivery ledger (`deliverOnce`, jobs, `runDeliveries`), campaigns, imports, unsubscribes | Keys every recipient (the recipient key above); at least 32 characters (`openssl rand -base64 32`), a shorter one counts as missing. The same value as `@softure-ai/privacy`'s. Missing: list mail answers `unavailable` with a log line naming the variable, `softure-mail campaign` stops before opening the database, and any other keying throws a `SoftureConfigError`. **Never change it**: every stored key derives from it and nothing stores the addresses to derive them again, so a new value forgets every opt-out and every delivery. |
| `MAILING_UNSUBSCRIBE_SECRET` | to send list mail | Signs and verifies unsubscribe links; at least 32 characters (`openssl rand -base64 32`), a shorter one counts as missing. Missing at send time: list mail answers `unavailable` with a log line naming the variable; transactional mail is unaffected. |
| `MAILING_UNSUBSCRIBE_SECRET_PREVIOUS` | during a rotation | The secret before the current one: verifies links in mail already sent, never signs. |

**Rotating the secret.** Links live as long as the mail that carries them. Never replace the
secret outright: move the current value to `MAILING_UNSUBSCRIBE_SECRET_PREVIOUS`, set a new
`MAILING_UNSUBSCRIBE_SECRET`, and keep the previous one for as long as old mail may still be
clicked. Losing the secret means every link already sent stops working.

## 7. Switches

None.

## 8. Appearance

The unsubscribe page is a `Card` from `@softure-ai/ui` with a plain form (it works without client
JavaScript; one small client component only cleans the address bar),
styled by the app's tokens. `createUnsubscribePage({ classNames, unstyled, Layout })` adds the app's
classes or its own layout (section 4).

## 9. Copy

`src/messages/en.ts`: `errors.mailing.{invalid_input,rejected,unavailable,suppressed,provider_refused,quota_exceeded,delivery_in_flight,delivery_uncertain}`
(the last two are job codes, for an admin screen that shows a delivery job's state),
`footer.{text,htmlLead,htmlLink}` (the list-mail footer, in the app's locale) and
`unsubscribe.*` (the page). `getMailingErrorMessage(messages, code)` returns the copy for a code;
override any text with `mailing({ messages: { en: { footer: { text: "…" } } } })`.

## 10. Hooks

The provider is the extension point (section 3).

**`onUnsubscribed(event, ctx)`** runs on every verified unsubscribe (the page's button or a mail
client's one-click POST), also a repeated one, in the transaction that stores the opt-out:
`event` is `{ recipientKey, source, link }` (the key is privacy's email key of the same address, never the
address; `link` is `{ scheme: "signed" }` or `{ scheme: "legacy", values }` with the values `verify`
accepted, so a hook can find the row a legacy link named), `ctx.db` is the transaction. A throw rolls the opt-out back: the route answers 500 and the
page offers a retry, so the opt-out and what the hook records never disagree. It does not run for
`suppressRecipient` (a bounce or a script is not the person's choice). Wire the waitlist's handler,
which withdraws its consents in privacy's ledger:

```ts
import { withdrawWaitlistConsents } from "@softure-ai/waitlist/server";

mailing({ from: "…", provider: resend(), onUnsubscribed: withdrawWaitlistConsents }),
```

**`legacyUnsubscribe: { params, verify }`** keeps unsubscribe links working that the app sent
before it adopted the module, in its own scheme (an HMAC over a sign-up id, say, on its own path).
`params` are the old link's query names (never `r` or `status`, which the module's links and page
own; `t` may be shared). An array names parameters the link must all carry; `{ required, optional }`
also names ones it may carry, for an app that sent more than one form on the same path (at most 8
names in all, at least one required). A link without `r` that carries every required one
(non-empty, at most 512 characters) is a legacy link, and its values also hold the optional ones it
has (an empty one counts as absent, one over 512 characters makes the link invalid): the page shows the same button with the values in hidden fields,
and the action and the one-click POST call `verify(values, ctx, env)`. `env` is the environment the
unsubscribe runs with (`process.env` in the page and the route; `unsubscribe(ctx, link, source, env)`
passes its own), so `verify` reads the old signing key from it and a test hands it one without
stubbing `process.env`. It returns the recipient's
**address** when the link is genuine, else `null`; the module records the opt-out under that
address's key and runs `onUnsubscribed`, exactly as for its own links. `verify` must check the
link's signature itself (in constant time): whatever address it returns is unsubscribed. A throw is
a failure (the page offers a retry, the route answers 500), not an invalid link. Mount the module's
page and route at the old paths too:

```ts
mailing({
  from: "…",
  provider: resend(),
  legacyUnsubscribe: { params: ["u", "t"], verify: ({ u, t }, ctx, env) => verifyOldLink(ctx.db, env.OLD_UNSUBSCRIBE_KEY, u, t) },
}),

// app/old-unsubscribe/page.tsx
export { UnsubscribePage as default } from "@softure-ai/mailing/next";
```

Two forms on one path (a signed `?u=<id>&t=<hmac>` in mail and a bare `?t=<token>` shown after
sign-up), an opt-out recorded on the app's own row, and a one-click route that never tells a live
token from a dead one:

```ts
mailing({
  from: "…",
  provider: resend(),
  oneClickInvalidLinkStatus: 200,
  legacyUnsubscribe: {
    params: { required: ["t"], optional: ["u"] },
    verify: ({ u, t }, ctx) => (u === undefined ? findAddressByToken(ctx.db, t) : verifyOldLink(ctx.db, u, t)),
  },
  onUnsubscribed: async (event, ctx) => {
    if (event.link.scheme === "legacy") await markSignupUnsubscribed(ctx.db, event.link.values);
  },
}),
```

**`liftSuppression(ctx, address)`** is the other direction: a module that has just recorded a new
explicit consent calls it in that consent's transaction. The consent must be provably the
recipient's (the waitlist calls it only when a sign-up's confirmation link is used, never for an
address typed into a form). It deletes the row only when its source is `page` or `one-click`; an
`operator` row stays. It returns whether it lifted one.

**Tests and e2e:** `fakeMailProvider()` keeps accepted mail in `provider.sent` (with the id it
answered) and honours idempotency keys like a real provider. `respond: (message) => ({ status:
"rejected" })` simulates failures. With `outboxFile` it also appends each mail as one JSON line, so a
test in another process (Playwright against `next start`) reads it with `readMailOutbox(file, { to })`.
Without an outbox file it refuses to run under `NODE_ENV=production`, where in-memory mail would
vanish. The example app sets `MAIL_OUTBOX` for its e2e (`examples/next-app/e2e/mailing-transport.spec.ts`).

## 11. GDPR

Addresses and content go to the provider only; never to logs or results. The suppression list
stores the recipient key, not the address: pseudonymous data (whoever holds `SOFTURE_EMAIL_KEY_SECRET`
can match it against a known address), kept after an account is deleted because it records the person's objection to
mail. The delivery ledger also stores recipient keys, never addresses, and campaigns hold no
personal data. So the module neither exports nor deletes per user (`privacy: { exports: false, deletes: false }`).

One-to-one mail is different: the queue keeps the recipient's address and the message until it is sent, and the
reply's text (without the quoted part) once it is read. These people usually have no account, so the module's privacy
flags stay off and the app answers their requests by address: `exportOutreachRecipient(ctx, address)` returns every
message and reply, also the replies the address sent from another conversation, `eraseOutreachRecipient(ctx, address)`
deletes them (follow-ups, replies and answers cascade). Erasure
leaves the suppression list alone, and nothing remembers the cooldown afterwards: when the person also objects,
`suppressRecipient` first. The app needs its own legal basis and notice for one-to-one mail (legitimate interest is
usual for business contacts); the module does not decide it.

## 12. Limitations

- One recipient per call; no cc or bcc.
- Attachments are sent as regular files: no inline images (`cid:`), no content scanning. Campaigns
  (`softure-mail campaign`) carry none.
- `sendMail` does not retry: the caller retries `unavailable` with the same `idempotencyKey` (Resend
  keeps keys for 24 hours; `gmail()` and `smtp()` have no key, so a retry after an unknown outcome may send twice), uses `deliverOnce`, which keeps the state between runs, or enqueues it with
  `enqueueDelivery`, which retries it from a job.
- Exactly-once ends where the provider's idempotency window ends: a sender that dies after the
  provider accepted a mail and before the outcome was written leaves an `uncertain` claim once
  `uncertainClaimMs` passes; retaking it (`retakeUncertain`) may send that mail twice. No delivery,
  bounce or complaint webhooks yet: the app reports bounces, replies and complaints (`recordBounce`, ...).
- Deliverability rates count events on the day they happened and sends on the day they went out; a bounce of
  yesterday's mail counts today. The default free-mail and disposable lists are short; pass maintained ones.
- Campaigns have no personalisation, scheduling or markdown: the body is sent as written.
- Suppression is global per address: no per-list preferences. A person comes back in through a
  module's explicit consent (`liftSuppression`, e.g. a confirmed waitlist sign-up); an operator row is
  removed by hand (`getRecipientKey(address)`).
- Lowercasing the whole address merges `Ada@` and `ada@` (allowed to differ by RFC 5321, never in
  practice); an unsubscribe then covers both.
- A named sender carries no reply-to of its own: pass `replyTo` on the mail. Campaigns and
  `softure-mail test` always send from `from`.
- The display name in `from` and `senders` cannot contain commas, semicolons or quotes (no RFC 5322 quoting).
- One-to-one mail: one message per mailbox and dispatch run, so the schedule's interval caps the pace; replies are
  read only through a `MailboxReader` (`gmailReader()` today; no IMAP reader). A reply that neither sits in the
  conversation, quotes the `Message-ID` nor comes from an address we wrote to is not matched. No open or click tracking.
- Address checks are structural (one `@`, a dot in the domain, no separators); the provider has the
  last word.

## Build

`npm run build -w modules/mailing` runs `tsc -p tsconfig.build.json`.
