# @softure-ai/outbound

One-to-one mail from a mailbox the app connected (Gmail through `@softure-ai/connections`), sent the way a person
writes: inside local office hours, a few a day while the mailbox warms up, at random minutes; follow-ups in the same
thread unless the recipient answered; replies read back and handed to the app.

## 1. What it provides

- **A queue with its content**: `queueMessage(ctx, { mailbox, scope, to, subject, text, html?, ownerId?, follows?,
  skipIfReplied?, notBefore? })` stores the message until its slot. A first message is refused for a recipient on
  mailing's suppression list (`outbound.suppressed`), for one contacted within `cooldownDays`
  (`outbound.recently_contacted`) and for a scope the recipient already has (`outbound.duplicate`). A follow-up
  (`follows: <message id>`) goes to the same recipient with `Re: <subject>`. `cancelMessage(ctx, id)` cancels a
  queued one.
- **Pacing**: `dispatchDue(ctx)` (a jobs schedule, every minute) sends at most one message per mailbox and run, when a
  slot of the mailbox's local day has passed that the day has not used. The day's cap follows the warm-up
  (`[{ untilDay: 3, cap: 5 }, { untilDay: 7, cap: 10 }, { untilDay: 14, cap: 20 }]` by default, days counted from the
  mailbox's first send), then `dailyCap`. Slots are spread at random through the window, at least `minGapMinutes`
  apart, seeded by the mailbox and the local date, so every worker and every run of the day agrees. The claim runs
  under a lock per mailbox, so two workers never spend one slot twice.
- **Threads**: a follow-up waits until its first message was sent, goes into its thread (`threadId`, `In-Reply-To`,
  `References`), is skipped (`outbound.thread_replied`) when the thread got a reply, an opt-out or a bounce, and is
  cancelled when its first message was rejected.
- **Exactly once**: each message gets its `Message-ID` when it is queued; the same value also travels in
  `X-Entity-Ref-ID` (`REFERENCE_HEADER`). A claim left behind by a crash (older than `staleClaimMs`) is resolved by
  `findSentMessage`: closed as sent when the mailbox has a message to that recipient with that `Message-ID` or
  reference, sent again only when it does not.
- **The mailbox's `Message-ID`**: Gmail replaces the `Message-ID` a client writes. After a send the adapter reads the
  header Gmail gave the message and the module stores that one, so follow-ups (`In-Reply-To`, `References`) and
  bounces that quote it point to what the recipient really got. When that read fails the send still counts and the
  module's own id stays; the follow-up then threads by Gmail's thread id.
- **Failures**: a refused message is `rejected`; an unavailable mailbox queues the message again after its
  `Retry-After` or a backoff (1, 2, 4 … minutes, up to an hour) until `maxAttempts`; a refused sender (revoked
  connection, 403) gives the attempt back and stops the mailbox until the connection is fixed.
- **Replies**: `syncReplies(ctx)` (a jobs schedule, every few minutes) reads what arrived since the stored history
  point, keeps the messages of the module's threads (and bounces that quote a `Message-ID`), cuts the quoted part,
  reads the kind (`bounce` by delivery report or mailer daemon, `auto-reply` by `Auto-Submitted`, `X-Autoreply`,
  `Precedence` or subject, `opt-out` by patterns, else `reply`), stores it once, suppresses the recipient in mailing
  after a bounce or an opt-out, and calls `onReply` in the same transaction. The first sync only stores the point; an
  expired point starts again from now (`gap: true`).
- **Reads**: `getSendBudget(ctx, mailboxId)`, `getMailboxOverview(ctx)` (day, replies by kind, last sync).
- **Recipients' data**: `exportRecipientData(ctx, address)`, `eraseRecipient(ctx, address)`.
- **Pure helpers** (`.`): `getLocalMoment`, `getDayCap`, `getSendSlots`, `getDueCount`, `buildRawMessage`,
  `parseMailbox`, `stripQuotedText`, `classifyReply`.

## 2. Installation

```bash
npm install @softure-ai/outbound @softure-ai/mailing @softure-ai/jobs @softure-ai/connections
```

`@softure-ai/connections` is needed only by `gmailMailbox`.

## 3. Configuration

```ts
// softure.config.ts
import { connections } from "@softure-ai/connections";
import { jobs } from "@softure-ai/jobs";
import { mailing } from "@softure-ai/mailing";
import { outbound } from "@softure-ai/outbound";
import { gmailMailbox, GMAIL_SCOPES } from "@softure-ai/outbound/gmail";

export default defineSoftureConfig({
  modules: [
    connections({ providers: [{ id: "google", kind: "oauth", preset: "google", scopes: [...GMAIL_SCOPES] }] }),
    jobs({
      queues: { "outbound.dispatch": {}, "outbound.sync": {} },
      schedules: { "outbound.dispatch": { every: "1m" }, "outbound.sync": { every: "5m" } },
    }),
    mailing({ from: "App <hello@mail.example.com>", provider: resend() }),
    outbound({
      mailboxes: [
        {
          id: "sales",
          from: "Ann Smith <ann@example.com>",
          provider: gmailMailbox({ provider: "google" }),
          timeZone: "Europe/Warsaw",
          window: { start: "08:00", end: "13:00", days: [1, 2, 3, 4] },
          dailyCap: 30,
          // warmup: [...] (default 5 / 10 / 20 for days 0-2 / 3-6 / 7-13), [] for a warm mailbox
          // minGapMinutes: 3, signature: "Ann Smith\nExample Ltd"
        },
      ],
      // cooldownDays: 90, maxAttempts: 5, staleClaimMs: 15 * 60_000,
      // quoteMarkers: [/^Am .+ schrieb .+:$/], optOutPatterns: [/^\W*nein\b/i],
      // classifyReply: async ({ message, text, guess }, ctx) => guess,
      onReply: async (event, ctx) => {
        /* mark the lead replied, in ctx.db (the reply's transaction) */
      },
    }),
  ],
});
```

| Option | Default | Meaning |
| --- | --- | --- |
| `mailboxes[].id` | (required) | lowercase letters, digits and `-` |
| `mailboxes[].from` | (required) | `Name <address>` of the connected mailbox |
| `mailboxes[].provider` | (required) | `gmailMailbox({ provider, accountId?, ownerId? })` or `createFakeMailbox()` |
| `mailboxes[].timeZone` | (required) | IANA time zone of the window |
| `mailboxes[].window` | 09:00–16:00, Mon–Fri | `{ start, end, days }`, local `HH:MM` and ISO weekdays |
| `mailboxes[].dailyCap` | (required) | messages a day once warm, follow-ups included |
| `mailboxes[].warmup` | 5 / 10 / 20 | caps by days since the first send |
| `mailboxes[].minGapMinutes` | `3` | minutes between two sends |
| `mailboxes[].signature` | none | appended after `-- ` to the plain text |
| `cooldownDays` | `90` | days before a recipient may get another first message; `0` off |
| `maxAttempts` | `5` | attempts while the mailbox is unavailable |
| `staleClaimMs` | 15 minutes | when a claim counts as left behind |
| `quoteMarkers`, `optOutPatterns` | `[]` | added to the English defaults |
| `classifyReply` | none | replaces the built-in kind |
| `onReply` | none | called for every new reply, in its transaction |

## 4. Mounting

Nothing to mount. Register the handlers of `/jobs` under the queues the schedules name:

```ts
import { defineOutboundDispatchHandler, defineOutboundSyncHandler } from "@softure-ai/outbound/jobs";

export const handlers: JobHandlers = {
  "outbound.dispatch": defineOutboundDispatchHandler(),
  "outbound.sync": defineOutboundSyncHandler(),
};
```

Connect the Google account on the connections page; the connection needs `GMAIL_SCOPES` (send and read).

## 5. Migrations and tables

Schema `outbound`, migration `0001_create_messages_replies_cursors.sql`:

- `messages`: the queue and the send ledger. One row per scope and recipient key, the content, the `Message-ID`,
  status `queued | claimed | sent | rejected | skipped | cancelled`, attempts, the mailbox's message and thread ids and
  the local day of the send.
- `replies`: one row per message read in a thread of the module (`mailbox`, the mailbox's message id unique), its
  kind and text without the quote.
- `cursors`: each mailbox's history point.

## 6. Environment variables

None of its own. Mailing's `SOFTURE_EMAIL_KEY_SECRET` keys the recipients (required); the Google connection needs
connections' keyring and Google client credentials.

## 7. Switches

None.

## 8. Appearance

No components. `getMailboxOverview` gives an operator screen its data.

## 9. Copy

`src/messages/en.ts`: `errors.<code>` for every `outbound.*` code, `replyKinds.<kind>`. `getOutboundErrorMessage`.

## 10. Hooks

- `onReply(event, ctx)`: every new reply, in the transaction that stores it (`ctx.db`); a throw rolls the reply back
  and the next sync reads it again.
- `classifyReply({ message, text, guess }, ctx)`: the reply's kind instead of the rules, e.g. an LLM judge. Called
  before the transaction.

## 11. GDPR

Recipients are seldom the app's users, so the module does not register a user privacy contributor.
`exportRecipientData(ctx, address)` returns every message to the address and every reply in their threads;
`eraseRecipient(ctx, address)` deletes them. Mailing's suppression list keeps a recipient's opt-out by key (no
address), so an erased recipient is still never contacted again.

## 12. Limitations

- Gmail only for now; the `MailboxProvider` contract leaves room for IMAP/SMTP or Microsoft Graph.
- No sequences or campaign engine: the app queues each step (`follows`).
- No admin page yet (`getMailboxOverview` is its data).
- Built-in reply rules know English phrases and language-neutral headers; other languages come from options or
  `classifyReply`.
- Gmail keeps history for about a week: a mailbox not synced for longer skips what arrived meanwhile (`gap`).
- Pacing is per mailbox, not per recipient domain.

## Build

`npm run build -w modules/outbound` runs `tsc -p tsconfig.build.json`. Releasing:
[scripts/release/README.md](../../scripts/release/README.md).
