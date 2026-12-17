# Research: mailing-one-to-one-1795

## How things work today (master + #1796 on this branch)
- `sendMail(ctx, mail, options)` (`src/server/send-mail.ts`) validates the mail, resolves the sender from `from` /
  `senders`, checks list mail against the suppression list (transactional mail skips it), composes a
  `ProviderMessage` and calls the one configured `provider` with a timeout. One provider per app.
- `deliverOnce(ctx, { scope, mail })` (`src/server/deliveries.ts`) claims `mailing.deliveries (scope, recipient_key)`
  in one upsert, sends with the idempotency key `<scope>:<recipient key>`, closes with `sent` / `rejected` or
  releases (`retry-later`, `halted`). A claim older than `staleClaimMs` is taken over and sent again with the same
  key; Resend folds it, but Gmail and SMTP have no idempotency key, so a retake can send twice.
- `@softure-ai/mailing/jobs`: `enqueueDelivery` + `defineDeliveryJobHandler` run `deliverOnce` from a job.
- #1796 adds `gmail({ getAccessToken, replaceRejectedToken })` (upload endpoint, raw RFC 822), `smtp()`,
  `buildMimeMessage` (a `Message-ID` derived from the idempotency key, `X-Entity-Ref-ID` from the key, kept by Gmail),
  `ENTITY_REF_HEADER`, `getEntityRefId`. The Gmail send answer has `threadId` but the provider drops it.
- `@softure-ai/jobs/server`: `getSyncCursor`, `advanceSyncCursor` (compare-and-set), `processSyncItem` (per item
  ledger, the item's transaction, attempts), `skipSyncItem`, `waitSyncItem`. Exactly what reply polling needs.
- Gmail replaces a client's `Message-ID` on send (checked on 2026-12-16 against public reports); the real one is read
  with `messages.get?format=metadata`. Reading needs `gmail.readonly` (or `gmail.metadata`); with `gmail.send` only,
  the read answers 403.

## What the change touches
- `src/contract.ts`, `src/options.ts`, `src/server/send-mail.ts`, `src/server/deliveries.ts`,
  `src/providers/gmail.ts`, `src/index.ts`, `src/server/index.ts`, `src/jobs/*`, a new migration `0007`,
  `src/schema.ts`, `module.json` (tables), README, CHANGELOG, `package.json` (minor bump).
- New: `src/outreach/` (pacing, classification, queue, dispatch, replies), tests per part with the fake provider and
  a fake reader.

## Earlier decisions to keep
- Results, never throws, for provider failures; a malformed scope throws.
- The payload of a job holds ids, never a mail.
- Recipient keys (`getRecipientKey`) for every stored recipient; the address is stored only where a send needs it.

## Risks
- Two migrations land on this branch from different threads (#1797 works on top): number them in order.
- Gmail endpoint switch for threads: the upload endpoint takes no `threadId`; a thread send uses the JSON endpoint.

## SOFTURE modules that already cover parts
- Ledger, suppressions, providers: mailing. Sync cursor and per-item dedupe: jobs. Connections: tokens through the
  provider's callbacks (no new dependency).
