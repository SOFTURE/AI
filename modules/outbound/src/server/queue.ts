// The queue: a message waits here with its content until the dispatcher sends it in a slot of its mailbox. A first
// message is refused for a suppressed recipient and for one contacted within `cooldownDays`; a follow-up names the
// message whose thread it continues and goes to the same recipient.
import { randomUUID } from "node:crypto";
import { err, ok, type Err, type Ok } from "@softure-ai/core";
import { isSingleAddress, MAX_SUBJECT_LENGTH } from "@softure-ai/mailing";
import { getRecipientKey, isSuppressed } from "@softure-ai/mailing/server";
import { and, eq, gt, inArray, isNull, ne } from "drizzle-orm";
import type { OutboundContext } from "../contract.js";
import { createMessageId, parseMailbox } from "../mime.js";
import { messages } from "../schema.js";
import { findMailbox, getOutboundOptions } from "./options.js";

const SCOPE = /^[a-z0-9][a-z0-9._:-]*$/;
const MAX_SCOPE_LENGTH = 128;
const MAX_TEXT_LENGTH = 100_000;
const MAX_HTML_LENGTH = 500_000;
const MAX_OWNER_ID_LENGTH = 128;
const DAY_MS = 86_400_000;
const REPLY_PREFIX = /^\s*re:/i;

export interface QueueMessageInput {
  /** A mailbox id of `outbound({ mailboxes })`. */
  readonly mailbox: string;
  /**
   * What the message is about, unique per recipient: lowercase letters, digits and `._:-`, at most 128 characters,
   * e.g. `campaign-7:first`. A second message with the same scope and recipient is refused (`outbound.duplicate`).
   */
  readonly scope: string;
  /** The recipient's address. A follow-up may leave it out: it goes to its first message's recipient. */
  readonly to?: string;
  /** Required for a first message; a follow-up defaults to `Re: ` and the first message's subject. */
  readonly subject?: string;
  readonly text: string;
  readonly html?: string;
  /** The app's id of what the message is about (a lead, a contact), returned in `onReply`. */
  readonly ownerId?: string;
  /** The id of the message this one follows up: it goes into that thread, after that message was sent. */
  readonly follows?: string;
  /** For a follow-up: skip it when its thread got a reply, an opt-out or a bounce. Default true. */
  readonly skipIfReplied?: boolean;
  /** Not sent before this time; default now. */
  readonly notBefore?: Date;
}

export interface QueuedMessage {
  readonly id: string;
  readonly rfcMessageId: string;
}

export type QueueMessageResult =
  | Ok<QueuedMessage>
  | Err<"outbound.invalid_input" | "outbound.unknown_mailbox" | "outbound.suppressed" | "outbound.recently_contacted" | "outbound.duplicate">;

interface Parent {
  readonly mailbox: string;
  readonly toAddress: string;
  readonly subject: string;
}

async function findParent(ctx: OutboundContext, id: string): Promise<Parent | undefined> {
  const rows = await ctx.db
    .select({ mailbox: messages.mailbox, toAddress: messages.toAddress, subject: messages.subject })
    .from(messages)
    .where(eq(messages.id, id))
    .limit(1);
  return rows[0];
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function hasValidContent(input: QueueMessageInput): boolean {
  if (!SCOPE.test(input.scope) || input.scope.length > MAX_SCOPE_LENGTH) return false;
  if (input.text.trim() === "" || input.text.length > MAX_TEXT_LENGTH) return false;
  if (input.html !== undefined && input.html.length > MAX_HTML_LENGTH) return false;
  if (input.ownerId !== undefined && (input.ownerId === "" || input.ownerId.length > MAX_OWNER_ID_LENGTH)) return false;
  if (input.subject !== undefined && (input.subject.trim() === "" || input.subject.length > MAX_SUBJECT_LENGTH)) return false;
  return input.follows === undefined || isUuid(input.follows);
}

/** Whether the recipient got a first message from the module within the cooldown, under another scope. */
async function isRecentlyContacted(ctx: OutboundContext, recipientKey: string, scope: string): Promise<boolean> {
  const cooldownDays = getOutboundOptions(ctx.config).cooldownDays;
  if (cooldownDays === 0) return false;
  const since = new Date(ctx.clock.now().getTime() - cooldownDays * DAY_MS);
  const rows = await ctx.db
    .select({ id: messages.id })
    .from(messages)
    .where(
      and(
        eq(messages.recipientKey, recipientKey),
        isNull(messages.followsId),
        ne(messages.scope, scope),
        inArray(messages.status, ["queued", "claimed", "sent"]),
        gt(messages.createdAt, since),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

/**
 * Queues a message. Pass the caller's transaction as `ctx.db` to queue it with the app's own change. Throws on a
 * database failure and when `SOFTURE_EMAIL_KEY_SECRET` is missing (mailing's recipient key).
 */
export async function queueMessage(ctx: OutboundContext, input: QueueMessageInput): Promise<QueueMessageResult> {
  const mailbox = findMailbox(ctx.config, input.mailbox);
  if (mailbox === undefined) return err("outbound.unknown_mailbox");
  if (!hasValidContent(input)) return err("outbound.invalid_input");

  const parent = input.follows === undefined ? undefined : await findParent(ctx, input.follows);
  if (input.follows !== undefined && (parent === undefined || parent.mailbox !== mailbox.id)) return err("outbound.invalid_input");
  const to = input.to ?? parent?.toAddress;
  if (to === undefined || !isSingleAddress(to)) return err("outbound.invalid_input");
  const recipientKey = getRecipientKey(to);
  if (parent !== undefined && getRecipientKey(parent.toAddress) !== recipientKey) return err("outbound.invalid_input");
  const subject = input.subject ?? (parent === undefined ? undefined : REPLY_PREFIX.test(parent.subject) ? parent.subject : `Re: ${parent.subject}`);
  if (subject === undefined || subject.length > MAX_SUBJECT_LENGTH) return err("outbound.invalid_input");

  if (await isSuppressed(ctx, to)) return err("outbound.suppressed");
  if (parent === undefined && (await isRecentlyContacted(ctx, recipientKey, input.scope))) return err("outbound.recently_contacted");

  const now = ctx.clock.now();
  const id = randomUUID();
  const rfcMessageId = createMessageId(parseMailbox(mailbox.from)?.address ?? "localhost");
  const rows = await ctx.db
    .insert(messages)
    .values({
      id,
      mailbox: mailbox.id,
      scope: input.scope,
      recipientKey,
      toAddress: to,
      ownerId: input.ownerId ?? null,
      subject,
      textBody: input.text,
      htmlBody: input.html ?? null,
      followsId: input.follows ?? null,
      skipIfReplied: input.skipIfReplied ?? true,
      rfcMessageId,
      status: "queued",
      attempts: 0,
      notBefore: input.notBefore ?? now,
      createdAt: now,
    })
    .onConflictDoNothing({ target: [messages.scope, messages.recipientKey] })
    .returning({ id: messages.id });
  if (rows.length === 0) return err("outbound.duplicate");
  return ok({ id, rfcMessageId });
}

/** Cancels a message still waiting in the queue. True when it was queued and is now cancelled. */
export async function cancelMessage(ctx: OutboundContext, id: string): Promise<boolean> {
  if (!isUuid(id)) return false;
  const rows = await ctx.db
    .update(messages)
    .set({ status: "cancelled" })
    .where(and(eq(messages.id, id), eq(messages.status, "queued")))
    .returning({ id: messages.id });
  return rows.length > 0;
}
