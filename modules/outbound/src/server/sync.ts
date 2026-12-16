// Reply sync: reads what arrived in a mailbox since its stored history point, keeps the messages that belong to a
// thread the module started (by the mailbox's thread id, or for a bounce by a `Message-ID` it quotes), stores each
// once with its kind, suppresses the recipient after a bounce or an opt-out, and calls the app's `onReply` in the
// same transaction. The history point moves only after every message of the batch was handled, so a failure re-reads
// the batch next time and the unique reply id keeps it from being stored twice.
import { randomUUID } from "node:crypto";
import { suppressRecipient } from "@softure-ai/mailing/server";
import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { classifyReply, stripQuotedText } from "../classify.js";
import type { InboundMessage, MailboxFailure, OutboundContext, ReplyKind } from "../contract.js";
import { parseMailbox } from "../mime.js";
import { DEFAULT_OPT_OUT_PATTERNS, DEFAULT_QUOTE_MARKERS, type MailboxOptions, type OutboundOptions } from "../options.js";
import { cursors, messages, replies } from "../schema.js";
import { getOutboundOptions } from "./options.js";

const MAX_REPLY_TEXT = 100_000;
const MESSAGE_ID_IN_TEXT = /<[^<>@\s]+@[^<>@\s]+>/g;
const MAX_QUOTED_IDS = 50;

/** What one sync did for one mailbox. */
export interface MailboxSync {
  readonly mailboxId: string;
  /** Messages read from the mailbox's history. */
  readonly read: number;
  /** New replies stored. */
  readonly stored: number;
  /** True on the first sync, which only stores the mailbox's current history point. */
  readonly started: boolean;
  /** True when the stored point was too old: the sync started again from now and messages in between were not read. */
  readonly gap: boolean;
  /** Why the sync stopped before the end; the next one reads the same messages again. */
  readonly failed: MailboxFailure["error"] | null;
}

interface MatchedMessage {
  readonly id: string;
  readonly scope: string;
  readonly ownerId: string | null;
  readonly toAddress: string;
}

/** Reads new replies of every mailbox, or of the one named. Throws on a database failure and when `onReply` throws. */
export async function syncReplies(ctx: OutboundContext, options: { readonly mailbox?: string } = {}): Promise<MailboxSync[]> {
  const configured = getOutboundOptions(ctx.config);
  const results: MailboxSync[] = [];
  for (const mailbox of configured.mailboxes) {
    if (options.mailbox !== undefined && mailbox.id !== options.mailbox) continue;
    results.push(await syncMailbox(ctx, configured, mailbox));
  }
  return results;
}

async function saveCursor(ctx: OutboundContext, mailboxId: string, cursor: string): Promise<void> {
  const now = ctx.clock.now();
  await ctx.db.insert(cursors).values({ mailbox: mailboxId, cursor, updatedAt: now }).onConflictDoUpdate({ target: cursors.mailbox, set: { cursor, updatedAt: now } });
}

async function syncMailbox(ctx: OutboundContext, options: OutboundOptions, mailbox: MailboxOptions): Promise<MailboxSync> {
  const summary = { mailboxId: mailbox.id, read: 0, stored: 0, started: false, gap: false, failed: null };
  const stored = await ctx.db.select({ cursor: cursors.cursor }).from(cursors).where(eq(cursors.mailbox, mailbox.id)).limit(1);
  const cursor = stored[0]?.cursor;
  if (cursor === undefined) {
    const current = await mailbox.provider.getCursor(ctx);
    if (!current.ok) return { ...summary, failed: current.error };
    await saveCursor(ctx, mailbox.id, current.value);
    return { ...summary, started: true };
  }
  const changes = await mailbox.provider.listChanges(ctx, cursor);
  if (!changes.ok) {
    if (changes.error !== "outbound.cursor_expired") return { ...summary, failed: changes.error };
    const current = await mailbox.provider.getCursor(ctx);
    if (!current.ok) return { ...summary, failed: current.error };
    await saveCursor(ctx, mailbox.id, current.value);
    return { ...summary, gap: true };
  }
  const ownAddress = parseMailbox(mailbox.from)?.address.toLowerCase() ?? null;
  let read = 0;
  let storedCount = 0;
  for (const id of changes.value.messageIds) {
    const fetched = await mailbox.provider.getMessage(ctx, id);
    if (!fetched.ok) return { ...summary, read, stored: storedCount, failed: fetched.error };
    read += 1;
    const message = fetched.value;
    if (message === null || message.fromAddress === ownAddress) continue;
    if (await storeReply(ctx, options, mailbox, message)) storedCount += 1;
  }
  await saveCursor(ctx, mailbox.id, changes.value.cursor);
  return { ...summary, read, stored: storedCount };
}

/** The outbound message a reply belongs to: the latest sent one of its thread, else one whose `Message-ID` it quotes. */
async function findRepliedMessage(ctx: OutboundContext, mailboxId: string, message: InboundMessage): Promise<MatchedMessage | undefined> {
  const columns = { id: messages.id, scope: messages.scope, ownerId: messages.ownerId, toAddress: messages.toAddress };
  const byThread = await ctx.db
    .select(columns)
    .from(messages)
    .where(and(eq(messages.mailbox, mailboxId), eq(messages.providerThreadId, message.threadId)))
    .orderBy(desc(messages.sentAt))
    .limit(1);
  if (byThread[0] !== undefined) return byThread[0];
  const quoted = [...new Set(message.text.match(MESSAGE_ID_IN_TEXT) ?? [])].slice(0, MAX_QUOTED_IDS);
  if (quoted.length === 0) return undefined;
  const byId = await ctx.db
    .select(columns)
    .from(messages)
    .where(and(eq(messages.mailbox, mailboxId), inArray(messages.rfcMessageId, quoted), isNotNull(messages.sentAt)))
    .limit(1);
  return byId[0];
}

async function readKind(ctx: OutboundContext, options: OutboundOptions, message: InboundMessage, text: string): Promise<ReplyKind> {
  const guess = classifyReply(message, text, [...DEFAULT_OPT_OUT_PATTERNS, ...options.optOutPatterns]);
  return options.classifyReply === undefined ? guess : options.classifyReply({ message, text, guess }, ctx);
}

/** Stores a reply once; true when it was new. */
async function storeReply(ctx: OutboundContext, options: OutboundOptions, mailbox: MailboxOptions, message: InboundMessage): Promise<boolean> {
  const matched = await findRepliedMessage(ctx, mailbox.id, message);
  if (matched === undefined) return false;
  const known = await ctx.db
    .select({ id: replies.id })
    .from(replies)
    .where(and(eq(replies.mailbox, mailbox.id), eq(replies.providerMessageId, message.id)))
    .limit(1);
  if (known.length > 0) return false;
  const text = stripQuotedText(message.text, [...DEFAULT_QUOTE_MARKERS, ...options.quoteMarkers]).slice(0, MAX_REPLY_TEXT);
  const kind = await readKind(ctx, options, message, text);
  return ctx.db.transaction(async (tx) => {
    const txCtx: OutboundContext = { ...ctx, db: tx };
    const replyId = randomUUID();
    const inserted = await tx
      .insert(replies)
      .values({ id: replyId, mailbox: mailbox.id, providerMessageId: message.id, messageId: matched.id, kind, receivedAt: message.receivedAt, textBody: text, createdAt: ctx.clock.now() })
      .onConflictDoNothing({ target: [replies.mailbox, replies.providerMessageId] })
      .returning({ id: replies.id });
    if (inserted.length === 0) return false;
    if (kind === "bounce" || kind === "opt-out") await suppressRecipient(txCtx, matched.toAddress, "operator");
    await options.onReply?.(
      { replyId, mailboxId: mailbox.id, kind, messageId: matched.id, scope: matched.scope, ownerId: matched.ownerId, receivedAt: message.receivedAt, text },
      txCtx,
    );
    return true;
  });
}
