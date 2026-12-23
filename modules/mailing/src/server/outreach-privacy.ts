// A recipient's part of the one-to-one queue, for a GDPR access or erasure request. Prospects have no account, so the
// request names the address; rows are found by its recipient key, and replies the address sent by its sender address. The suppression list and the delivery ledger keep
// only keys and stay as they are: a suppression records the person's objection, which erasure must not forget.
import { ok, type Ok } from "@softure-ai/core";
import { and, asc, eq, inArray, ne } from "drizzle-orm";
import type { ReplyKind } from "../contract.js";
import { outreachMessages, outreachReplies, type OutreachStatus } from "../schema.js";
import type { OutreachContext } from "./outreach.js";
import { getRecipientKey } from "./unsubscribe-link.js";

/** What the queue holds about one address, as it appears in an access request's answer. */
export interface OutreachRecipientData {
  readonly messages: readonly {
    readonly id: string;
    readonly mailbox: string;
    readonly scope: string;
    readonly to: string;
    readonly subject: string;
    readonly text: string;
    readonly html: string | null;
    readonly status: OutreachStatus;
    readonly ownerId: string | null;
    readonly createdAt: Date;
    readonly sentAt: Date | null;
    readonly replies: readonly { readonly kind: ReplyKind; readonly receivedAt: Date; readonly text: string }[];
  }[];
  /** Replies the address sent in a conversation that started with another address (`messageId` is its message). */
  readonly replies: readonly { readonly messageId: string; readonly kind: ReplyKind; readonly receivedAt: Date; readonly text: string }[];
}

/** A reply's sender as the sync stores it: lowercase, trimmed. */
function getSenderAddress(address: string): string {
  return address.trim().toLowerCase();
}

/** Replies sent from `address` to messages that went to another address, oldest first. */
async function listRepliesFrom(ctx: OutreachContext, input: { readonly address: string; readonly recipientKey: string }): Promise<OutreachRecipientData["replies"]> {
  const rows = await ctx.db
    .select({ messageId: outreachReplies.messageId, kind: outreachReplies.kind, receivedAt: outreachReplies.receivedAt, text: outreachReplies.textBody })
    .from(outreachReplies)
    .innerJoin(outreachMessages, eq(outreachMessages.id, outreachReplies.messageId))
    .where(and(eq(outreachReplies.fromAddress, getSenderAddress(input.address)), ne(outreachMessages.recipientKey, input.recipientKey)))
    .orderBy(asc(outreachReplies.receivedAt), asc(outreachReplies.id));
  return rows;
}

/**
 * Every queued or sent message to `address` and the replies matched to them, and the replies `address` sent to
 * messages to someone else, oldest first. Reads only.
 */
export async function exportOutreachRecipient(ctx: OutreachContext, address: string): Promise<Ok<OutreachRecipientData>> {
  const recipientKey = getRecipientKey(address);
  const messages = await ctx.db
    .select()
    .from(outreachMessages)
    .where(eq(outreachMessages.recipientKey, recipientKey))
    .orderBy(asc(outreachMessages.createdAt), asc(outreachMessages.id));
  const repliesFrom = await listRepliesFrom(ctx, { address, recipientKey });
  if (messages.length === 0) return ok({ messages: [], replies: repliesFrom });
  const replies = await ctx.db
    .select()
    .from(outreachReplies)
    .where(inArray(outreachReplies.messageId, messages.map((message) => message.id)))
    .orderBy(asc(outreachReplies.receivedAt), asc(outreachReplies.id));
  return ok({
    messages: messages.map((message) => ({
      id: message.id,
      mailbox: message.mailbox,
      scope: message.scope,
      to: message.toAddress,
      subject: message.subject,
      text: message.textBody,
      html: message.htmlBody,
      status: message.status,
      ownerId: message.ownerId,
      createdAt: message.createdAt,
      sentAt: message.sentAt,
      replies: replies
        .filter((reply) => reply.messageId === message.id)
        .map((reply) => ({ kind: reply.kind, receivedAt: reply.receivedAt, text: reply.textBody })),
    })),
    replies: repliesFrom,
  });
}

/**
 * Deletes every message to `address`, its follow-ups and its replies, and every reply `address` sent (with the answers
 * to it), and answers how many messages and replies of the address's own went. A message the
 * dispatcher holds at that moment may still be sent; its outcome then updates nothing. The address can be contacted
 * again afterwards (nothing remembers the cooldown): record an objection with a suppression first when there is one.
 */
export async function eraseOutreachRecipient(ctx: OutreachContext, address: string): Promise<Ok<{ readonly messages: number; readonly replies: number }>> {
  const deleted = await ctx.db
    .delete(outreachMessages)
    .where(eq(outreachMessages.recipientKey, getRecipientKey(address)))
    .returning({ id: outreachMessages.id });
  const replies = await ctx.db
    .delete(outreachReplies)
    .where(eq(outreachReplies.fromAddress, getSenderAddress(address)))
    .returning({ id: outreachReplies.id });
  return ok({ messages: deleted.length, replies: replies.length });
}
