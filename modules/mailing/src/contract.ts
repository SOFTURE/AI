// Result types, error codes and the provider contract of the mailing module. No user-facing copy
// here: the UI translates codes through `messages` (docs/02-module-standard.md §6).
import type { Err, ErrorCode, ModuleContext, Ok } from "@softure-ai/core";
import type { Queryable } from "@softure-ai/db";

export type MailingErrorCode =
  /** The mail or its options were refused before anything left the process. Fix the input; do not retry. */
  | "mailing.invalid_input"
  /** The provider refused the mail. Retrying the same request will not help. */
  | "mailing.rejected"
  /** The provider could not be reached or did not answer in time. Retry later, with the same idempotency key. */
  | "mailing.unavailable"
  /** A list mail to a recipient who unsubscribed. Nothing was sent; do not retry. */
  | "mailing.suppressed"
  /**
   * The provider refuses the sender, not the mail: a wrong or revoked API key, a suspended or restricted account
   * (HTTP 401/403). Every other mail would fail the same way: stop sending, fix the account, then retry.
   */
  | "mailing.provider_refused"
  /** The account's sending quota is spent (HTTP 429 that is not a rate limit). Stop sending; retry when it renews. */
  | "mailing.quota_exceeded";

/** Why `queueOutreach` refused a one-to-one message, beyond `mailing.invalid_input` and `mailing.suppressed`. */
export type OutreachErrorCode =
  /** The recipient got a first one-to-one mail within `outreach.cooldownDays` under another scope. Nothing is queued. */
  | "mailing.recently_contacted"
  /** A one-to-one message with this scope already exists for the recipient. */
  | "mailing.duplicate"
  /** The follow-up's conversation got a reply, an opt-out or a bounce, so it was skipped. */
  | "mailing.thread_replied";

/** The state of the admin page's cancel form: idle, done, or the code of the refusal. */
export interface MailingPanelFormState {
  readonly status: "idle" | "ok" | "error";
  /** `auth.forbidden`, `mailing.not_cancellable` (the message is no longer queued), or a `safeError` code. */
  readonly error?: ErrorCode;
}

/** The codes a delivery job fails or retries with that are not a provider's answer (`@softure-ai/mailing/jobs`). */
export type DeliveryJobErrorCode =
  /** Another sender holds a fresh claim on the delivery; the job looks again once that claim could be stale. */
  | "mailing.delivery_in_flight"
  /** A claim older than the provider keeps its idempotency key is open: the mail may have gone out. Not retried. */
  | "mailing.delivery_uncertain";

/** The codes that are about the sending account, not the mail: a run of sends stops at the first one. */
export const HALTING_ERROR_CODES: ReadonlySet<MailingErrorCode> = new Set(["mailing.provider_refused", "mailing.quota_exceeded"]);

/** Why an unsubscribe link was refused: missing, malformed, or not signed by a current secret. */
export type UnsubscribeErrorCode = "mailing.invalid_link";

/** The kind of every mail that is not list mail: sent whatever the recipient unsubscribed from. */
export const TRANSACTIONAL_KIND = "transactional";

/**
 * How an opt-out arrived: a mail client's one-click POST, the page's button, an operator, the recipient's own answer
 * to a one-to-one mail (`reply`), or a delivery report saying the address does not take mail (`bounce`).
 */
export type SuppressionSource = "one-click" | "page" | "operator" | "reply" | "bounce";

/**
 * The link an unsubscribe came through, once verified: the module's signed link, or a legacy link with the values
 * the app's `verify` accepted (only the names the link carried), so a hook can find the row that link named.
 */
export type VerifiedUnsubscribeLink = { readonly scheme: "signed" } | { readonly scheme: "legacy"; readonly values: Readonly<Record<string, string>> };

/** What `onUnsubscribed` receives: who opted out (never the address), how, and through which link. */
export interface UnsubscribeEvent {
  /** The recipient key of the link: privacy's email key of the same address (`getEmailKey`). */
  readonly recipientKey: string;
  readonly source: Extract<SuppressionSource, "one-click" | "page">;
  readonly link: VerifiedUnsubscribeLink;
}

/**
 * Called on every verified unsubscribe, in the suppression's transaction (`ctx.db` is that
 * transaction): a throw rolls the opt-out back and the unsubscribe fails, so the consent ledger
 * and the suppression list never disagree. Set in `mailing({ onUnsubscribed })`.
 */
export type OnUnsubscribedHook = (event: UnsubscribeEvent, ctx: ModuleContext<Queryable>) => Promise<void>;

/** What `filterCampaignRecipient` receives for each recipient of a campaign. */
export interface CampaignRecipient {
  readonly address: string;
  /** The recipient key of the address (`getRecipientKey`). */
  readonly recipientKey: string;
  readonly campaign: { readonly id: string; readonly kind: string };
}

/**
 * Decides whether a campaign goes to a recipient, e.g. by the consent scope the app stored for the address. A
 * recipient it refuses is skipped before the ledger is touched, so a later re-run sends to them once they qualify.
 * A throw stops the campaign, like a database failure. Set in `mailing({ filterCampaignRecipient })`.
 */
export type CampaignRecipientFilter = (recipient: CampaignRecipient, ctx: ModuleContext<Queryable>) => Promise<boolean>;

/**
 * Lists the addresses a campaign goes to, from the app's own data (e.g. the people who opted in to its kind), so a
 * campaign can run where the database is without a recipients file. Duplicates are fine; `filterCampaignRecipient`
 * and the suppression list still apply. A throw stops the campaign. Set in `mailing({ listCampaignRecipients })`.
 */
export type CampaignRecipientSource = (
  campaign: { readonly id: string; readonly kind: string },
  ctx: ModuleContext<Queryable>,
) => Iterable<string> | AsyncIterable<string> | Promise<Iterable<string>>;

/**
 * The query names of a legacy link. An array lists names the link must all carry. The object form adds names it
 * may carry: a link is legacy when it has every `required` name, and the `optional` ones it has go to `verify` too.
 * At most 8 names in all, none repeated, never `r` or `status`.
 */
export type LegacyUnsubscribeParams = readonly string[] | { readonly required: readonly string[]; readonly optional?: readonly string[] };

/**
 * Unsubscribe links an app sent before it adopted the module, in its own scheme. `params` are the query names of
 * such a link; `verify` receives the values the link carried (every required name, the optional names that are
 * present and non-empty, each at most 512 characters) and returns the recipient's address when the link is genuine,
 * else `null`. It must check the link's signature itself: whatever address it returns is unsubscribed. `env` is the
 * environment `unsubscribe` was given (`process.env` in the page and the route), so the old signing key is read
 * from it and a test passes its own instead of stubbing `process.env`. A throw reads as a failure (the person may
 * try again), not as a bad link.
 */
export interface LegacyUnsubscribe {
  readonly params: LegacyUnsubscribeParams;
  readonly verify: (
    values: Readonly<Record<string, string>>,
    ctx: ModuleContext<Queryable>,
    env: Readonly<Record<string, string | undefined>>,
  ) => Promise<string | null>;
}

/** One mail to one recipient. A mail to a list is a loop over recipients, never a list in `to`. */
export interface OutgoingMail {
  /** Exactly one address: `ada@example.com`. */
  readonly to: string;
  /** One line, 1 to 998 characters. */
  readonly subject: string;
  /** The plain-text body. Required: every mail carries a text part. */
  readonly text: string;
  /** The HTML body, already rendered to a string. */
  readonly html?: string;
  /**
   * Extra headers, for example `List-Unsubscribe`. They cannot replace the envelope, the sender or
   * the body's encoding: reserved names are refused (`RESERVED_HEADERS`).
   */
  readonly headers?: Readonly<Record<string, string>>;
  /**
   * Where replies to this mail go, exactly one address (e.g. the buyer of a request mailed to the
   * operator). Replaces `mailing({ replyTo })` for this mail; without it the configured one is used.
   */
  readonly replyTo?: string;
  /**
   * The name of a sender of `mailing({ senders })`, e.g. `alerts`; without it the mail goes out from `from`. Never an
   * address, so a request can never choose the sender. An unknown name is `mailing.invalid_input` (`fields=sender`).
   */
  readonly sender?: string;
  /**
   * The id of a mailbox of `mailing({ mailboxes })`, e.g. `sales`: the mail goes through that mailbox's provider and
   * from its address. Not together with `sender`. An unknown id is `mailing.invalid_input` (`fields=mailbox`).
   */
  readonly mailbox?: string;
  /**
   * The provider's id of a thread to send the mail into (`SentMail.threadId` of an earlier mail), e.g. a follow-up in
   * a Gmail conversation. Give the threading headers (`In-Reply-To`, `References`) in `headers`. A provider without
   * threads ignores it.
   */
  readonly threadId?: string;
  /**
   * `transactional` (the default) for mail the recipient needs whatever they unsubscribed from:
   * password resets, receipts, account notices. Any other kebab-case name (e.g. `newsletter`) is
   * list mail: it gets a signed unsubscribe link in a footer and the RFC 8058 headers, and is
   * refused with `mailing.suppressed` for a recipient who unsubscribed. Unsubscribing covers every
   * list kind.
   */
  readonly kind?: string;
  /**
   * Files sent with the mail, e.g. an invoice PDF or a report. Checked before anything leaves the process: at most
   * `mailing({ attachments: { maxCount } })` files and `maxTotalBytes` bytes in all, a plain filename and a content
   * type from the allow-list. The provider must declare `supportsAttachments`. Never logged: a failure logs the count,
   * the content types and the sizes only.
   */
  readonly attachments?: readonly MailAttachment[];
}

/** One file attached to a mail. */
export interface MailAttachment {
  /** The name the recipient sees, e.g. `invoice-2026-10.pdf`: 1 to 255 characters, no path separators or control characters. */
  readonly filename: string;
  /** The MIME type, e.g. `application/pdf`; it must be on the module's allow-list (`attachments.contentTypes`). */
  readonly contentType: string;
  /** The file's bytes, at least one. A Node `Buffer` is a `Uint8Array` too. */
  readonly content: Uint8Array;
}

/** What an attachment looks like in a log, a dry run or an app's own records: everything but the bytes. */
export interface AttachmentSummary {
  readonly filename: string;
  readonly contentType: string;
  /** The content's length in bytes. */
  readonly size: number;
}

export interface SendMailOptions {
  /**
   * Makes a retry safe: the provider treats requests with the same key as one mail (Resend keeps a
   * key for 24 hours). 1 to 256 visible ASCII characters, e.g. `campaign-42:recipient-7`.
   */
  readonly idempotencyKey?: string;
}

/** A mail the provider accepted. */
export interface SentMail {
  /** The provider's message id. */
  readonly id: string;
  /** The provider's name, e.g. `resend`. */
  readonly provider: string;
  /** The provider's thread id, when it has threads (Gmail): pass it as `OutgoingMail.threadId` to answer in it. */
  readonly threadId?: string;
  /**
   * The `Message-ID` the mail went out with, without angle brackets, when the provider reports it. Gmail replaces the
   * one the module writes, so a follow-up's `In-Reply-To` must use this one.
   */
  readonly messageId?: string;
}

/**
 * A failed send: the code, the provider's HTTP status when it answered with one, and how many seconds it asked to
 * wait before the next try when it said so (`Retry-After`).
 */
export type SendMailFailure = Err<MailingErrorCode> & { readonly httpStatus?: number; readonly retryAfterSeconds?: number };

export type SendMailResult = Ok<SentMail> | SendMailFailure;

/**
 * What a provider receives: a validated mail with the sender from the configuration (the mail's named sender, else
 * `from`) and the mail's or the configured reply-to.
 */
export interface ProviderMessage {
  readonly from: string;
  readonly to: string;
  readonly replyTo: string | null;
  readonly subject: string;
  readonly text: string;
  readonly html: string | null;
  readonly headers: Readonly<Record<string, string>>;
  readonly idempotencyKey: string | null;
  /** The provider thread to send into (`OutgoingMail.threadId`), only when the mail names one. */
  readonly threadId?: string;
  /** The mail's attachments, only when it has any; given only to a provider that declares `supportsAttachments`. */
  readonly attachments?: readonly MailAttachment[];
}

/**
 * What a provider answers. `httpStatus` is logged and returned with the failure; the mail never is. `refused` is the
 * provider refusing the sender (key, account), `quota_exceeded` a spent sending quota; `rejected` is about this mail.
 * `retryAfterSeconds` is the wait the provider asked for (`Retry-After`), a whole number of seconds, 0 or more.
 */
export type ProviderOutcome =
  | { readonly status: "sent"; readonly id: string; readonly threadId?: string; readonly messageId?: string }
  | { readonly status: ProviderFailureStatus; readonly httpStatus?: number; readonly retryAfterSeconds?: number };

export type ProviderFailureStatus = "rejected" | "unavailable" | "refused" | "quota_exceeded";

/**
 * A mail service adapter. `send` should resolve with an outcome for every failure it knows; a
 * throw reads as `unavailable`. It receives a signal that aborts at the configured timeout.
 */
export interface MailProvider {
  /** A short lowercase name for logs and `SentMail.provider`. */
  readonly name: string;
  /**
   * True when `send` delivers `ProviderMessage.attachments`. Without it, a mail with attachments is refused as
   * `mailing.invalid_input` before the provider is called, so an adapter written before attachments existed never
   * drops a file silently.
   */
  readonly supportsAttachments?: boolean;
  send(message: ProviderMessage, context: { readonly signal: AbortSignal }): Promise<ProviderOutcome>;
  /**
   * Looks for a mail this account already sent with this idempotency key (e.g. by the `X-Entity-Ref-ID` that
   * `buildMimeMessage` derives from it).
   * The delivery ledger asks before it sends a delivery again (a claim taken over, a released attempt), so a provider
   * without idempotency keys (Gmail, SMTP) does not mail twice when an earlier send's answer was lost. `unknown` when
   * the provider cannot tell (no read access); the ledger then sends.
   */
  findSent?(lookup: SentMailLookup, context: { readonly signal: AbortSignal }): Promise<FindSentOutcome>;
}

/** What `MailProvider.findSent` looks for. */
export interface SentMailLookup {
  /** The idempotency key the mail was sent with (`ProviderMessage.idempotencyKey`). */
  readonly idempotencyKey: string;
  /** The recipient's address. */
  readonly to: string;
  /** The mail cannot have been sent before this moment. */
  readonly sentAfter: Date;
}

/** `found` with the provider's ids, `none` when the account has no such mail, `unknown` when it cannot tell. */
export type FindSentOutcome =
  | { readonly status: "found"; readonly id: string; readonly threadId?: string; readonly messageId?: string }
  | { readonly status: "none" }
  | { readonly status: "unknown" };

/**
 * A message read from a mailbox (`MailboxReader.getMessage`). Header names are lowercase and a header that repeats
 * keeps every value; everything in it is the sender's text, so it is data, never instructions or markup to render.
 */
export interface InboundMessage {
  /** The mailbox's own id of the message. */
  readonly id: string;
  /** The mailbox's id of the conversation the message is in, the one a sent mail's `threadId` names. */
  readonly threadId: string;
  readonly receivedAt: Date;
  readonly headers: Readonly<Record<string, readonly string[]>>;
  /** The sender's address, lowercase, without a display name; `null` when the header is missing or unreadable. */
  readonly fromAddress: string | null;
  readonly subject: string;
  /** The readable text: the `text/plain` part, else the HTML part as plain text. */
  readonly text: string;
  /** The top part's MIME type, e.g. `multipart/report; report-type=delivery-status` for a bounce. */
  readonly contentType: string;
}

/** Why a mailbox read failed: `unavailable` clears up on its own (retry later), `refused` needs the account fixed. */
export type ReadFailure = {
  readonly status: "unavailable" | "refused";
  readonly httpStatus?: number;
  readonly retryAfterSeconds?: number;
};

/** The mailbox's current history point, or why it could not be read. */
export type CursorOutcome = { readonly status: "ok"; readonly cursor: string } | ReadFailure;

/**
 * The ids of the messages added since a history point, oldest first, and the point to read from next. `hasMore`: the
 * read stopped at its page limit, so the next read from `cursor` goes on where this one stopped. `cursor_expired`: the
 * point is too old for the mailbox; read from `getCursor` on.
 */
export type ChangesOutcome =
  | { readonly status: "ok"; readonly messageIds: readonly string[]; readonly cursor: string; readonly hasMore: boolean }
  | { readonly status: "cursor_expired" }
  | ReadFailure;

/**
 * The ids of the messages received since a time, oldest first. `hasMore`: the list stopped at the reader's limit and
 * keeps the newest messages, so older ones since that time were not listed.
 */
export type ReceivedSinceOutcome = { readonly status: "ok"; readonly messageIds: readonly string[]; readonly hasMore: boolean } | ReadFailure;

/** One message, `gone` when the mailbox no longer has it (deleted since it was listed). */
export type MessageOutcome = { readonly status: "ok"; readonly message: InboundMessage } | { readonly status: "gone" } | ReadFailure;

/**
 * Reads what arrives in a mailbox, for the replies to one-to-one mail (`gmailReader()`; a test reader in
 * `@softure-ai/mailing/testing`). Set per mailbox in `mailing({ mailboxes: { id: { reader } } })`.
 */
export interface MailboxReader {
  /** A short name for logs, e.g. `gmail`. */
  readonly name: string;
  /** The current history point: a read from it sees only what arrives later. */
  getCursor(context: { readonly signal: AbortSignal }): Promise<CursorOutcome>;
  listChanges(cursor: string, context: { readonly signal: AbortSignal }): Promise<ChangesOutcome>;
  /**
   * Optional: the messages received since a time. When a stored history point has expired, the reply sync reads what
   * arrived since its last read with it instead of skipping that time; without it the sync reports a gap.
   */
  listReceivedSince?(since: Date, context: { readonly signal: AbortSignal }): Promise<ReceivedSinceOutcome>;
  getMessage(id: string, context: { readonly signal: AbortSignal }): Promise<MessageOutcome>;
}

/** How a message in a conversation a one-to-one mail started is read: a person's answer, or one of the automatic kinds. */
export type ReplyKind = "reply" | "auto-reply" | "bounce" | "opt-out";

/** The module context a reply hook or classifier gets (`ctx.db` is the reply's transaction). */
export type OutreachHookContext = ModuleContext<Queryable>;

/** What a `ReplyClassifier` receives: the message, its text without the quoted part, and the built-in rules' guess. */
export interface ReplyToClassify {
  readonly message: InboundMessage;
  readonly text: string;
  readonly guess: ReplyKind;
}

/** Decides the kind of a reply instead of the built-in rules, e.g. with an LLM; return `guess` to keep the rules' answer. */
export type ReplyClassifier = (reply: ReplyToClassify, ctx: OutreachHookContext) => Promise<ReplyKind>;

/** What `onReply` receives about a stored reply. */
export interface ReplyEvent {
  readonly replyId: string;
  readonly mailbox: string;
  readonly kind: ReplyKind;
  /** The one-to-one message whose conversation the reply is in. */
  readonly messageId: string;
  /** The scope the app gave that message. */
  readonly scope: string;
  /** The app's owner id of that message, when it gave one. */
  readonly ownerId: string | null;
  readonly receivedAt: Date;
  /** The reply's text without the quoted part. */
  readonly text: string;
}

/**
 * Called for every new reply in the transaction that stores it (`ctx.db` is that transaction): a throw rolls the reply
 * back and the next sync reads it again. Set in `mailing({ outreach: { onReply } })`.
 */
export type OnReplyHook = (event: ReplyEvent, ctx: OutreachHookContext) => Promise<void>;
