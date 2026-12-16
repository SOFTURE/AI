// What the module holds about one recipient, for a data subject's access request, and its erasure. Recipients are
// rarely the app's users (a lead, a contact), so these take the address, not a user id. Erasure deletes the
// recipient's messages and their replies; mailing's suppression list keeps its opt-out, which holds no address.
import { getRecipientKey } from "@softure-ai/mailing/server";
import { asc, eq, inArray } from "drizzle-orm";
import type { OutboundContext, ReplyKind } from "../contract.js";
import { messages, replies, type MessageStatus } from "../schema.js";

export interface RecipientData {
  readonly messages: readonly {
    readonly id: string;
    readonly mailbox: string;
    readonly scope: string;
    readonly subject: string;
    readonly text: string;
    readonly status: MessageStatus;
    readonly createdAt: Date;
    readonly sentAt: Date | null;
  }[];
  readonly replies: readonly { readonly messageId: string; readonly kind: ReplyKind; readonly receivedAt: Date; readonly text: string }[];
}

/** Every message to the address and every reply in their threads. Throws on a database failure. */
export async function exportRecipientData(ctx: OutboundContext, address: string): Promise<RecipientData> {
  const rows = await ctx.db
    .select({
      id: messages.id,
      mailbox: messages.mailbox,
      scope: messages.scope,
      subject: messages.subject,
      text: messages.textBody,
      status: messages.status,
      createdAt: messages.createdAt,
      sentAt: messages.sentAt,
    })
    .from(messages)
    .where(eq(messages.recipientKey, getRecipientKey(address)))
    .orderBy(asc(messages.createdAt));
  if (rows.length === 0) return { messages: [], replies: [] };
  const replyRows = await ctx.db
    .select({ messageId: replies.messageId, kind: replies.kind, receivedAt: replies.receivedAt, text: replies.textBody })
    .from(replies)
    .where(
      inArray(
        replies.messageId,
        rows.map((row) => row.id),
      ),
    )
    .orderBy(asc(replies.receivedAt));
  return { messages: rows, replies: replyRows };
}

/** Deletes every message to the address and their replies; returns how many messages. Throws on a database failure. */
export async function eraseRecipient(ctx: OutboundContext, address: string): Promise<number> {
  const deleted = await ctx.db.delete(messages).where(eq(messages.recipientKey, getRecipientKey(address))).returning({ id: messages.id });
  return deleted.length;
}
