// The one-to-one queue: a message from a mailbox waits here with its content until the dispatcher sends it in a slot of
// the mailbox's day (`dispatchOutreach`). A first message is refused for a suppressed recipient and for one contacted
// within `outreach.cooldownDays`; a follow-up names the message whose conversation it continues and goes to the same
// recipient from the same mailbox. An answer names a stored reply instead and goes to the address that reply came from,
// in its conversation.
import { randomUUID } from "node:crypto";
import { err, ok, type Err, type ModuleContext, type Ok } from "@softure-ai/core";
import type { Queryable } from "@softure-ai/db";
import { and, eq, gt, inArray, isNull, ne } from "drizzle-orm";
import { isMailbox, isSingleAddress, MAX_SUBJECT_LENGTH } from "../address.js";
import type { OutreachErrorCode } from "../contract.js";
import { getEntityRefId, parseMailbox } from "../mime.js";
import { mailboxPacingSchema, type MailboxOptions, type MailboxPacing, type MailboxPacingInput } from "../options.js";
import { outreachMessages, outreachReplies } from "../schema.js";
import { getSenderDomain } from "./dns.js";
import { getMailingOptions } from "./options.js";
import { isSuppressed } from "./suppressions.js";
import { getRecipientKey } from "./unsubscribe-link.js";

export type OutreachContext = ModuleContext<Queryable>;

/** The ledger scope of a one-to-one message: its own scope behind `outreach:`, apart from every other delivery. */
export const OUTREACH_SCOPE_PREFIX = "outreach:";

const SCOPE = /^[a-z0-9][a-z0-9._:-]*$/;
/** 128, the ledger's limit, less the prefix. */
export const MAX_OUTREACH_SCOPE_LENGTH = 128 - OUTREACH_SCOPE_PREFIX.length;
const MAX_TEXT_LENGTH = 100_000;
const MAX_HTML_LENGTH = 500_000;
const MAX_OWNER_ID_LENGTH = 128;
const MAX_FROM_LENGTH = 320;
const DAY_MS = 86_400_000;
const REPLY_PREFIX = /^\s*re:/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface QueueOutreachInput {
  /** A mailbox of `mailing({ mailboxes })` that has `pacing`. */
  readonly mailbox: string;
  /**
   * What the message is about, unique per recipient: lowercase letters, digits and `._:-`, at most 119 characters,
   * e.g. `campaign-7:first`. A second message with the same scope and recipient is refused (`mailing.duplicate`).
   */
  readonly scope: string;
  /**
   * The message's sender, e.g. a campaign's alias `Ann at Acme <ann.acme@example.com>`: an address or `Name <address>`
   * on the domain of the mailbox's `from` (the account signs that domain), else `mailing.invalid_input`. The account
   * must be allowed to send as that address (a Gmail "Send mail as" alias). Default: the first message's sender for a
   * follow-up, else the mailbox's `from`.
   */
  readonly from?: string;
  /**
   * The recipient's address. A follow-up may leave it out: it goes to its first message's recipient; an answer goes to
   * the reply's sender, and a `to` that is another address is `mailing.invalid_input`.
   */
  readonly to?: string;
  /** Required for a first message; a follow-up defaults to `Re: ` and the first message's subject. */
  readonly subject?: string;
  /** The plain text body. The app writes its own sentence on how to opt out: one-to-one mail gets no list footer. */
  readonly text: string;
  readonly html?: string;
  /** The app's id of what the message is about (a lead, a contact), returned with its replies. */
  readonly ownerId?: string;
  /** The id of the message this one follows up: it goes into that conversation, after that message was sent. */
  readonly follows?: string;
  /**
   * The id of a stored reply (`ReplyEvent.replyId`) this message answers: it goes to the address the reply came from,
   * in the reply's conversation after the message the reply matched, with `In-Reply-To` on the reply's `Message-ID`.
   * Not together with `follows`. Both that address and the conversation's first recipient must not be suppressed. A
   * reply stored before migration 0011 has no sender and cannot be answered (`mailing.invalid_input`).
   */
  readonly answers?: string;
  /**
   * For a follow-up: skip it when its conversation got a reply, an opt-out or a bounce; for an answer, only one stored
   * after the reply it answers. Default true.
   */
  readonly skipIfReplied?: boolean;
  /** Not sent before this time; default now. */
  readonly notBefore?: Date;
}

export interface QueuedOutreach {
  readonly id: string;
}

export type QueueOutreachResult = Ok<QueuedOutreach> | Err<"mailing.invalid_input" | "mailing.suppressed" | Exclude<OutreachErrorCode, "mailing.thread_replied">>;

interface Parent {
  readonly mailbox: string;
  readonly toAddress: string;
  readonly fromAddress: string | null;
  readonly subject: string;
}

/** A mailbox of `mailing({ mailboxes })` that paces one-to-one mail. */
export type OutreachMailbox = MailboxOptions & { readonly pacing: MailboxPacing };

/** The mailbox of `mailing({ mailboxes })` with that id, when it paces one-to-one mail. */
export function findOutreachMailbox(ctx: Pick<OutreachContext, "config">, id: string): OutreachMailbox | null {
  const mailboxes = getMailingOptions(ctx.config).mailboxes ?? {};
  const mailbox = Object.hasOwn(mailboxes, id) ? mailboxes[id] : undefined;
  if (mailbox?.pacing === undefined) return null;
  return { ...mailbox, pacing: mailbox.pacing };
}

/**
 * The mailbox with the pacing of this run: `pacing` when the caller gives one, else the answer of
 * `outreach.resolvePacing`, else its static `pacing`; `null` for a mailbox without a static `pacing`. Throws, naming
 * the mailbox, for a pacing that does not parse (the app's bug), and when the resolver throws.
 */
export async function resolveOutreachMailbox(ctx: OutreachContext, id: string, pacing?: MailboxPacingInput): Promise<OutreachMailbox | null> {
  const mailbox = findOutreachMailbox(ctx, id);
  if (mailbox === null) return null;
  const input = pacing ?? (await getMailingOptions(ctx.config).outreach.resolvePacing?.(id, ctx)) ?? null;
  if (input === null) return mailbox;
  const parsed = mailboxPacingSchema.safeParse(input);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => `${issue.path.join(".") || "pacing"}: ${issue.message}`).join("; ");
    throw new Error(`@softure-ai/mailing: the pacing of mailbox ${id} is invalid: ${issues}`);
  }
  return { ...mailbox, pacing: parsed.data };
}

/** The ids of the mailboxes that pace one-to-one mail, in the order of the options. */
export function listOutreachMailboxIds(ctx: Pick<OutreachContext, "config">): string[] {
  return Object.entries(getMailingOptions(ctx.config).mailboxes ?? {})
    .filter(([, mailbox]) => mailbox.pacing !== undefined)
    .map(([id]) => id);
}

/** The `Message-ID` (without angle brackets) the mail of a scope and recipient goes out with from a mailbox. */
export function getOutreachMessageId(input: { readonly scope: string; readonly recipientKey: string; readonly from: string }): string {
  const address = parseMailbox(input.from).address;
  const domain = address.slice(address.lastIndexOf("@") + 1);
  return `${getEntityRefId(`${OUTREACH_SCOPE_PREFIX}${input.scope}:${input.recipientKey}`)}@${domain}`;
}

/** Whether `from` may send a message of `mailbox`: a single sender on the domain of the mailbox's own `from`. */
function isMailboxSender(from: string, mailbox: OutreachMailbox): boolean {
  return from.length <= MAX_FROM_LENGTH && isMailbox(from) && getSenderDomain(from) === getSenderDomain(mailbox.from);
}

function hasValidContent(input: QueueOutreachInput): boolean {
  if (!SCOPE.test(input.scope) || input.scope.length > MAX_OUTREACH_SCOPE_LENGTH) return false;
  if (input.text.trim() === "" || input.text.length > MAX_TEXT_LENGTH) return false;
  if (input.html !== undefined && input.html.length > MAX_HTML_LENGTH) return false;
  if (input.ownerId !== undefined && (input.ownerId === "" || input.ownerId.length > MAX_OWNER_ID_LENGTH)) return false;
  if (input.subject !== undefined && (input.subject.trim() === "" || input.subject.length > MAX_SUBJECT_LENGTH || /[\r\n]/.test(input.subject))) return false;
  if (input.notBefore !== undefined && Number.isNaN(input.notBefore.getTime())) return false;
  if (input.follows !== undefined && input.answers !== undefined) return false;
  return (input.follows === undefined || UUID.test(input.follows)) && (input.answers === undefined || UUID.test(input.answers));
}

async function findParent(ctx: OutreachContext, id: string): Promise<Parent | undefined> {
  const rows = await ctx.db
    .select({ mailbox: outreachMessages.mailbox, toAddress: outreachMessages.toAddress, fromAddress: outreachMessages.fromAddress, subject: outreachMessages.subject })
    .from(outreachMessages)
    .where(eq(outreachMessages.id, id))
    .limit(1);
  return rows[0];
}

interface AnsweredReply {
  readonly messageId: string;
  readonly fromAddress: string | null;
}

async function findAnsweredReply(ctx: OutreachContext, input: { readonly id: string; readonly mailbox: string }): Promise<AnsweredReply | undefined> {
  const rows = await ctx.db
    .select({ messageId: outreachReplies.messageId, fromAddress: outreachReplies.fromAddress })
    .from(outreachReplies)
    .where(and(eq(outreachReplies.id, input.id), eq(outreachReplies.mailbox, input.mailbox)))
    .limit(1);
  return rows[0];
}

/** Whether the recipient got a first one-to-one message within the cooldown, under another scope. */
async function isRecentlyContacted(ctx: OutreachContext, recipientKey: string, scope: string): Promise<boolean> {
  const cooldownDays = getMailingOptions(ctx.config).outreach.cooldownDays;
  if (cooldownDays === 0) return false;
  const since = new Date(ctx.clock.now().getTime() - cooldownDays * DAY_MS);
  const rows = await ctx.db
    .select({ id: outreachMessages.id })
    .from(outreachMessages)
    .where(
      and(
        eq(outreachMessages.recipientKey, recipientKey),
        isNull(outreachMessages.followsId),
        ne(outreachMessages.scope, scope),
        inArray(outreachMessages.status, ["queued", "claimed", "sent"]),
        gt(outreachMessages.createdAt, since),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

function getFollowUpSubject(parentSubject: string): string {
  return REPLY_PREFIX.test(parentSubject) ? parentSubject : `Re: ${parentSubject}`;
}

/**
 * Queues a one-to-one message. Pass the caller's transaction as `ctx.db` to queue it with the app's own change. Throws
 * on a database failure and when `SOFTURE_EMAIL_KEY_SECRET` is missing (the recipient key).
 */
export async function queueOutreach(ctx: OutreachContext, input: QueueOutreachInput): Promise<QueueOutreachResult> {
  const mailbox = findOutreachMailbox(ctx, input.mailbox);
  if (mailbox === null || !hasValidContent(input)) return err("mailing.invalid_input");
  const ownFrom = input.from?.trim();
  if (ownFrom !== undefined && !isMailboxSender(ownFrom, mailbox)) return err("mailing.invalid_input");

  const answered = input.answers === undefined ? undefined : await findAnsweredReply(ctx, { id: input.answers, mailbox: input.mailbox });
  if (input.answers !== undefined && (answered?.fromAddress ?? null) === null) return err("mailing.invalid_input");
  const followsId = answered?.messageId ?? input.follows;
  const parent = followsId === undefined ? undefined : await findParent(ctx, followsId);
  if (followsId !== undefined && parent?.mailbox !== input.mailbox) return err("mailing.invalid_input");
  // A follow-up goes to its first message's recipient, an answer to the reply's sender.
  const target = answered?.fromAddress ?? parent?.toAddress;
  const to = input.to?.trim() ?? target;
  if (to === undefined || !isSingleAddress(to)) return err("mailing.invalid_input");
  const recipientKey = getRecipientKey(to);
  if (target !== undefined && getRecipientKey(target) !== recipientKey) return err("mailing.invalid_input");
  const subject = input.subject ?? (parent === undefined ? undefined : getFollowUpSubject(parent.subject));
  if (subject === undefined || subject.length > MAX_SUBJECT_LENGTH) return err("mailing.invalid_input");

  const from = ownFrom ?? parent?.fromAddress ?? null;
  if (await isSuppressed(ctx, to)) return err("mailing.suppressed");
  if (answered !== undefined && parent !== undefined && (await isSuppressed(ctx, parent.toAddress))) return err("mailing.suppressed");
  if (parent === undefined && (await isRecentlyContacted(ctx, recipientKey, input.scope))) return err("mailing.recently_contacted");

  const now = ctx.clock.now();
  const id = randomUUID();
  const rows = await ctx.db
    .insert(outreachMessages)
    .values({
      id,
      mailbox: input.mailbox,
      scope: input.scope,
      recipientKey,
      toAddress: to,
      fromAddress: from,
      ownerId: input.ownerId ?? null,
      subject,
      textBody: input.text,
      htmlBody: input.html ?? null,
      followsId: followsId ?? null,
      answersId: input.answers ?? null,
      skipIfReplied: input.skipIfReplied ?? true,
      status: "queued",
      attempts: 0,
      notBefore: input.notBefore ?? now,
      rfcMessageId: getOutreachMessageId({ scope: input.scope, recipientKey, from: from ?? mailbox.from }),
      createdAt: now,
    })
    .onConflictDoNothing({ target: [outreachMessages.scope, outreachMessages.recipientKey] })
    .returning({ id: outreachMessages.id });
  if (rows.length === 0) return err("mailing.duplicate");
  return ok({ id });
}

/** Cancels a message still waiting in the queue; its queued follow-ups are cancelled by the next dispatch. */
export async function cancelOutreach(ctx: OutreachContext, id: string): Promise<boolean> {
  if (!UUID.test(id)) return false;
  const rows = await ctx.db
    .update(outreachMessages)
    .set({ status: "cancelled" })
    .where(and(eq(outreachMessages.id, id), eq(outreachMessages.status, "queued")))
    .returning({ id: outreachMessages.id });
  return rows.length > 0;
}
