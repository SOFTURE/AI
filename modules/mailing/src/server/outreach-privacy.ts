// A recipient's part of the one-to-one queue, for a GDPR access or erasure request. Prospects have no account, so the
// request names the address; rows are found by its recipient key. The suppression list and the delivery ledger keep
// only keys and stay as they are: a suppression records the person's objection, which erasure must not forget.
import { ok, type Ok } from "@softure-ai/core";
import { asc, eq, inArray } from "drizzle-orm";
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
}

/** Every queued or sent message to `address` and the replies matched to them, oldest first. Reads only. */
export async function exportOutreachRecipient(ctx: OutreachContext, address: string): Promise<Ok<OutreachRecipientData>> {
  const recipientKey = getRecipientKey(address);
  const messages = await ctx.db
    .select()
    .from(outreachMessages)
    .where(eq(outreachMessages.recipientKey, recipientKey))
    .orderBy(asc(outreachMessages.createdAt), asc(outreachMessages.id));
  if (messages.length === 0) return ok({ messages: [] });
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
  });
}

/**
 * Deletes every message to `address`, its follow-ups and its replies, and answers how many messages went. A message the
 * dispatcher holds at that moment may still be sent; its outcome then updates nothing. The address can be contacted
 * again afterwards (nothing remembers the cooldown): record an objection with a suppression first when there is one.
 */
export async function eraseOutreachRecipient(ctx: OutreachContext, address: string): Promise<Ok<{ readonly messages: number }>> {
  const deleted = await ctx.db
    .delete(outreachMessages)
    .where(eq(outreachMessages.recipientKey, getRecipientKey(address)))
    .returning({ id: outreachMessages.id });
  return ok({ messages: deleted.length });
}
