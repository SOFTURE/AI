// Result types, error codes and the mailbox provider contract of the outbound module. No user-facing copy here: the
// app translates codes through `messages` (docs/02-module-standard.md §6).
import type { Err, ModuleContext, Ok } from "@softure-ai/core";
import type { Queryable } from "@softure-ai/db";

export type OutboundContext = ModuleContext<Queryable>;

export type OutboundErrorCode =
  /** The message or its options were refused before anything was stored or sent. Fix the input; do not retry. */
  | "outbound.invalid_input"
  /** No mailbox with that id in `outbound({ mailboxes })`. */
  | "outbound.unknown_mailbox"
  /** The recipient unsubscribed, bounced or objected (mailing's suppression list). Nothing is sent. */
  | "outbound.suppressed"
  /** The recipient got a first message from this module within `cooldownDays`. Nothing is queued. */
  | "outbound.recently_contacted"
  /** A message with this scope already exists for the recipient. */
  | "outbound.duplicate"
  /** The follow-up's thread got a reply (or its first message was not sent), so the follow-up was skipped. */
  | "outbound.thread_replied"
  /** The mailbox refused the message itself. Retrying it will not help. */
  | "outbound.rejected"
  /** The mailbox could not be reached, timed out or asked to slow down. Retry later. */
  | "outbound.unavailable"
  /** The mailbox refuses the sender: a revoked or missing connection, a refused scope. Fix the connection. */
  | "outbound.mailbox_refused"
  /** The mailbox's history point is too old to read from; the sync starts again from now. */
  | "outbound.cursor_expired";

/** The codes about the mailbox, not the message: a dispatch run stops sending from that mailbox at the first one. */
export const HALTING_ERROR_CODES: ReadonlySet<OutboundErrorCode> = new Set(["outbound.mailbox_refused"]);

/** What the mailbox answered when a call failed: the code, and the HTTP status and wait when it gave them. */
export type MailboxFailure = Err<"outbound.rejected" | "outbound.unavailable" | "outbound.mailbox_refused"> & {
  readonly httpStatus?: number;
  readonly retryAfterSeconds?: number;
};

/** A message the mailbox sent. */
export interface MailboxSent {
  /** The mailbox's own id of the message. */
  readonly id: string;
  /** The mailbox's id of the thread the message is in. */
  readonly threadId: string;
  /**
   * The `Message-ID` header the message went out with, when the mailbox reports it. Gmail replaces the one the module
   * wrote, so the module stores this one: follow-ups answer it and replies quote it.
   */
  readonly messageId?: string;
}

/** What `findSentMessage` looks for: a message the module handed to the mailbox and whose answer it lost. */
export interface SentMessageLookup {
  /** The `Message-ID` the module wrote (angle brackets included); it also travels in `REFERENCE_HEADER`. */
  readonly messageId: string;
  /** The recipient's address. */
  readonly to: string;
  /** The claim time: the message cannot have been sent earlier. */
  readonly sentAfter: Date;
}

/** A message read from the mailbox. Header names are lowercase; a header that repeats keeps every value. */
export interface InboundMessage {
  readonly id: string;
  readonly threadId: string;
  readonly receivedAt: Date;
  readonly headers: Readonly<Record<string, readonly string[]>>;
  /** The sender's address, lowercase, without a display name; `null` when the header is missing or unreadable. */
  readonly fromAddress: string | null;
  readonly subject: string;
  /** The readable text: the `text/plain` part, else the HTML part without tags. */
  readonly text: string;
  /** The MIME type of the top part, e.g. `multipart/report; report-type=delivery-status` for a bounce. */
  readonly contentType: string;
}

/** The messages added to the mailbox since a history point, and the point to read from next time. */
export interface MailboxChanges {
  readonly messageIds: readonly string[];
  readonly cursor: string;
}

/**
 * A mailbox the module sends from and reads replies of. Every call gets the module context, so a provider that needs
 * another module (`gmailMailbox` reads its token through `@softure-ai/connections`) reaches it through `ctx.config`.
 */
export interface MailboxProvider {
  /** A short name for logs and the overview, e.g. `gmail`. */
  readonly kind: string;
  /** Sends an RFC 5322 message (CRLF lines); with `threadId`, into that thread. */
  readonly send: (ctx: OutboundContext, input: { readonly raw: string; readonly threadId?: string }) => Promise<Ok<MailboxSent> | MailboxFailure>;
  /**
   * Finds a message the mailbox sent whose `Message-ID` or `REFERENCE_HEADER` is `lookup.messageId`, so a send whose
   * answer was lost is not sent twice. `null` when there is none.
   */
  readonly findSentMessage: (ctx: OutboundContext, lookup: SentMessageLookup) => Promise<Ok<MailboxSent | null> | MailboxFailure>;
  /** The mailbox's current history point: a sync started from it sees only what arrives later. */
  readonly getCursor: (ctx: OutboundContext) => Promise<Ok<string> | MailboxFailure>;
  /** The ids of the messages added since `cursor`, oldest first. */
  readonly listChanges: (ctx: OutboundContext, cursor: string) => Promise<Ok<MailboxChanges> | MailboxFailure | Err<"outbound.cursor_expired">>;
  readonly getMessage: (ctx: OutboundContext, id: string) => Promise<Ok<InboundMessage | null> | MailboxFailure>;
}

/** How a message that arrived in a thread the module started is read. */
export type ReplyKind = "reply" | "auto-reply" | "bounce" | "opt-out";

/** What `classifyReply` receives: the message, its text without the quoted part, and the module's own guess. */
export interface ReplyToClassify {
  readonly message: InboundMessage;
  readonly text: string;
  readonly guess: ReplyKind;
}

/** Decides the kind of a reply instead of the built-in rules, e.g. with an LLM; return `guess` to keep the rules' answer. */
export type ReplyClassifier = (reply: ReplyToClassify, ctx: OutboundContext) => Promise<ReplyKind>;

/** What `onReply` receives about a stored reply. */
export interface ReplyEvent {
  readonly replyId: string;
  readonly mailboxId: string;
  readonly kind: ReplyKind;
  /** The outbound message whose thread the reply is in. */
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
 * Called for every new reply in the transaction that stores it (`ctx.db` is that transaction): a throw rolls the
 * reply back and the next sync reads it again. Set in `outbound({ onReply })`.
 */
export type OnReplyHook = (event: ReplyEvent, ctx: OutboundContext) => Promise<void>;
