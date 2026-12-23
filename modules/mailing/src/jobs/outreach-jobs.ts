// One-to-one mail through @softure-ai/jobs: the dispatcher and the reply sync as job handlers the app gives schedules,
// e.g.
//
//   jobs({ queues: { "mailing.outreach-dispatch": {}, "mailing.outreach-sync": {} },
//          schedules: { "mailing.outreach-dispatch": { every: "1m" }, "mailing.outreach-sync": { every: "5m" } } })
//   export const handlers: JobHandlers = {
//     "mailing.outreach-dispatch": defineOutreachDispatchHandler(),
//     "mailing.outreach-sync": defineOutreachSyncHandler(),
//   };
//
// The reply sync reads what arrived in each mailbox with a `reader` since its history point (a jobs sync cursor per
// mailbox), keeps the messages in a conversation a one-to-one mail started (by the provider's thread id, for a
// bounce by a Message-ID it quotes, else by the sender: a new mail from an address we wrote to), stores each once (a jobs sync item per message) with its kind, suppresses the
// recipient after a bounce or an opt-out, and calls `onReply` in the same transaction. The cursor moves only after
// every message of the batch was handled, so a failure re-reads the batch and the sync items keep it from counting twice.
// When the stored point has expired, a reader that lists by time gives what was received since the last read.
// Every sync stores how it ended per mailbox (`mailing.outreach_syncs`), which the admin page shows.
import { randomUUID } from "node:crypto";
import { ok } from "@softure-ai/core";
import { defineJobHandler, jobSyncCursorsTable, skipSyncItem, type JobHandler } from "@softure-ai/jobs";
import { advanceSyncCursor, getSyncCursor, processSyncItem, type JobsContext } from "@softure-ai/jobs/server";
import { and, desc, eq, inArray, isNotNull, lte } from "drizzle-orm";
import { z } from "zod";
import type { InboundMessage, MailboxReader, ReadFailure, ReplyKind } from "../contract.js";
import { isSingleAddress } from "../address.js";
import { parseMailbox } from "../mime.js";
import type { MailingOptions } from "../options.js";
import { classifyReply, DEFAULT_OPT_OUT_PATTERNS, DEFAULT_QUOTE_MARKERS, stripQuotedText } from "../replies.js";
import { outreachMessages, outreachReplies, outreachSyncs, type OutreachSyncOutcome } from "../schema.js";
import { getMailingOptions } from "../server/options.js";
import { dispatchOutreach } from "../server/outreach-dispatch.js";
import { suppressRecipient } from "../server/suppressions.js";
import { getRecipientKey } from "../server/unsubscribe-link.js";

const MAX_REPLY_TEXT = 100_000;
const MAX_QUOTED_IDS = 50;
/** How far before the last read a recovery after an expired point lists, for clocks that differ; stored replies are skipped. */
const RECOVERY_MARGIN_MS = 60 * 60 * 1000;
/** Reads a `<local@domain>` in a bounce's text one by one; bounded, so a long line costs linear time. */
const MESSAGE_ID_IN_TEXT = /<([^<>@\s]{1,200}@[^<>@\s]{1,200})>/g;
/** A reply's own `Message-ID` header: one `<local@domain>`, kept without the brackets. */
const MESSAGE_ID_HEADER = /^<([^<>@\s]+@[^<>@\s]+)>$/;
const MAX_MESSAGE_ID_LENGTH = 256;

/** The jobs sync source of a mailbox's replies (sync sources are lowercase). */
export function getReplySyncSource(mailbox: string): string {
  return `mailing.outreach-replies.${mailbox.toLowerCase()}`;
}

/** What one sync did for one mailbox. */
export interface OutreachSync {
  readonly mailbox: string;
  /** Messages read from the mailbox's history. */
  readonly read: number;
  /** New replies stored. */
  readonly stored: number;
  /** True on the first sync, which only stores the mailbox's current history point. */
  readonly started: boolean;
  /**
   * True when the stored point was too old and messages in between may be unread: the reader cannot list by time, or
   * its list since the last read was cut short. The sync goes on from now.
   */
  readonly gap: boolean;
  /** True when the reader stopped at its page limit: the next sync goes on from there. */
  readonly hasMore: boolean;
  /** Why the sync stopped before the end; the next one reads the same messages again. */
  readonly failed: ReadFailure["status"] | null;
}

interface MatchedMessage {
  readonly id: string;
  readonly scope: string;
  readonly ownerId: string | null;
  readonly toAddress: string;
}

/** Reads new replies of every mailbox with a `reader`, or of the one named. Throws on a database failure and when `onReply` throws. */
export async function syncOutreachReplies(ctx: JobsContext, options: { readonly mailbox?: string } = {}): Promise<OutreachSync[]> {
  const configured = getMailingOptions(ctx.config);
  const results: OutreachSync[] = [];
  for (const [id, mailbox] of Object.entries(configured.mailboxes ?? {})) {
    if (mailbox.reader === undefined || (options.mailbox !== undefined && id !== options.mailbox)) continue;
    const sync = await syncMailbox(ctx, configured, { id, from: mailbox.from, reader: mailbox.reader });
    await recordOutreachSync(ctx, sync);
    results.push(sync);
  }
  return results;
}

function getSyncOutcome(sync: OutreachSync): OutreachSyncOutcome {
  if (sync.failed !== null) return sync.failed;
  if (sync.gap) return "gap";
  return sync.started ? "started" : "ok";
}

/** Stores how the mailbox's sync ended, for the admin page; a gap keeps its time until the next gap. */
async function recordOutreachSync(ctx: JobsContext, sync: OutreachSync): Promise<void> {
  const now = ctx.clock.now();
  const outcome = getSyncOutcome(sync);
  const gapAt = outcome === "gap" ? now : null;
  await ctx.db
    .insert(outreachSyncs)
    .values({ mailbox: sync.mailbox, syncedAt: now, outcome, gapAt })
    .onConflictDoUpdate({
      target: outreachSyncs.mailbox,
      set: { syncedAt: now, outcome, ...(gapAt === null ? {} : { gapAt }) },
    });
}

interface SyncedMailbox {
  readonly id: string;
  readonly from: string;
  readonly reader: MailboxReader;
}

async function syncMailbox(ctx: JobsContext, options: MailingOptions, mailbox: SyncedMailbox): Promise<OutreachSync> {
  const summary: OutreachSync = { mailbox: mailbox.id, read: 0, stored: 0, started: false, gap: false, hasMore: false, failed: null };
  const source = getReplySyncSource(mailbox.id);
  const signal = AbortSignal.timeout(options.timeoutMs);
  const cursor = await getSyncCursor(ctx, source);
  if (cursor === null) {
    const current = await mailbox.reader.getCursor({ signal });
    if (current.status !== "ok") return { ...summary, failed: current.status };
    await advanceSyncCursor(ctx, { source, from: null, to: current.cursor });
    return { ...summary, started: true };
  }
  const changes = await mailbox.reader.listChanges(cursor, { signal: AbortSignal.timeout(options.timeoutMs) });
  if (changes.status === "cursor_expired") return recoverExpiredCursor(ctx, options, { mailbox, source, cursor, summary });
  if (changes.status !== "ok") return { ...summary, failed: changes.status };

  const handled = await readMessages(ctx, options, { mailbox, source, messageIds: changes.messageIds });
  if (handled.failed !== null) return { ...summary, ...handled };
  await advanceSyncCursor(ctx, { source, from: cursor, to: changes.cursor });
  return { ...summary, ...handled, hasMore: changes.hasMore };
}

interface ExpiredCursor {
  readonly mailbox: SyncedMailbox;
  readonly source: string;
  readonly cursor: string;
  readonly summary: OutreachSync;
}

/**
 * The stored point is older than the mailbox keeps: take the current point first, then read what was received since
 * the last read (when the reader lists by time), and move to the current point. A gap remains only when the reader
 * cannot list by time or its list was cut short.
 */
async function recoverExpiredCursor(ctx: JobsContext, options: MailingOptions, expired: ExpiredCursor): Promise<OutreachSync> {
  const { mailbox, source, cursor, summary } = expired;
  const current = await mailbox.reader.getCursor({ signal: AbortSignal.timeout(options.timeoutMs) });
  if (current.status !== "ok") return { ...summary, failed: current.status };
  const lastRead = await getCursorMovedAt(ctx, source);
  if (mailbox.reader.listReceivedSince === undefined || lastRead === null) {
    await advanceSyncCursor(ctx, { source, from: cursor, to: current.cursor });
    return { ...summary, gap: true };
  }
  const since = new Date(lastRead.getTime() - RECOVERY_MARGIN_MS);
  const listed = await mailbox.reader.listReceivedSince(since, { signal: AbortSignal.timeout(options.timeoutMs) });
  if (listed.status !== "ok") return { ...summary, failed: listed.status };
  const messageIds = await skipStoredReplies(ctx, mailbox.id, listed.messageIds);
  const handled = await readMessages(ctx, options, { mailbox, source, messageIds });
  if (handled.failed !== null) return { ...summary, ...handled };
  await advanceSyncCursor(ctx, { source, from: cursor, to: current.cursor });
  return { ...summary, ...handled, gap: listed.hasMore };
}

/** When the source's cursor last moved: the end of the last sync that read the mailbox's history. */
async function getCursorMovedAt(ctx: JobsContext, source: string): Promise<Date | null> {
  const [row] = await ctx.db.select({ updatedAt: jobSyncCursorsTable.updatedAt }).from(jobSyncCursorsTable).where(eq(jobSyncCursorsTable.source, source));
  return row?.updatedAt ?? null;
}

/** The ids not stored yet as replies of the mailbox, in their order. */
async function skipStoredReplies(ctx: JobsContext, mailbox: string, messageIds: readonly string[]): Promise<readonly string[]> {
  if (messageIds.length === 0) return messageIds;
  const stored = await ctx.db
    .select({ id: outreachReplies.providerMessageId })
    .from(outreachReplies)
    .where(and(eq(outreachReplies.mailbox, mailbox), inArray(outreachReplies.providerMessageId, [...messageIds])));
  const storedIds = new Set(stored.map((row) => row.id));
  return messageIds.filter((id) => !storedIds.has(id));
}

interface ReadMessages {
  readonly read: number;
  readonly stored: number;
  readonly failed: ReadFailure["status"] | null;
}

/** Fetches and handles each listed message; stops at the first failed read, so the batch is read again next time. */
async function readMessages(
  ctx: JobsContext,
  options: MailingOptions,
  input: { readonly mailbox: SyncedMailbox; readonly source: string; readonly messageIds: readonly string[] },
): Promise<ReadMessages> {
  const ownAddress = parseMailbox(input.mailbox.from).address.toLowerCase();
  let read = 0;
  let stored = 0;
  for (const messageId of input.messageIds) {
    const fetched = await input.mailbox.reader.getMessage(messageId, { signal: AbortSignal.timeout(options.timeoutMs) });
    if (fetched.status === "gone") continue;
    if (fetched.status !== "ok") return { read, stored, failed: fetched.status };
    read += 1;
    if (fetched.message.fromAddress === ownAddress) continue;
    if (await handleMessage(ctx, options, { source: input.source, mailbox: input.mailbox.id, message: fetched.message })) stored += 1;
  }
  return { read, stored, failed: null };
}

/**
 * The one-to-one message a reply belongs to: the latest sent one of its conversation, else one whose Message-ID it
 * quotes, else (a new mail from the recipient) the latest one sent to its sender before it arrived.
 */
async function findRepliedMessage(ctx: JobsContext, mailbox: string, message: InboundMessage): Promise<MatchedMessage | undefined> {
  const columns = { id: outreachMessages.id, scope: outreachMessages.scope, ownerId: outreachMessages.ownerId, toAddress: outreachMessages.toAddress };
  const byThread = await ctx.db
    .select(columns)
    .from(outreachMessages)
    .where(and(eq(outreachMessages.mailbox, mailbox), eq(outreachMessages.providerThreadId, message.threadId), isNotNull(outreachMessages.sentAt)))
    .orderBy(desc(outreachMessages.sentAt))
    .limit(1);
  if (byThread[0] !== undefined) return byThread[0];
  const quoted = [...new Set(Array.from(message.text.matchAll(MESSAGE_ID_IN_TEXT), (match) => match[1] ?? ""))].filter((id) => id !== "").slice(0, MAX_QUOTED_IDS);
  if (quoted.length === 0) return findMessageToSender(ctx, mailbox, message);
  const byId = await ctx.db
    .select(columns)
    .from(outreachMessages)
    .where(and(eq(outreachMessages.mailbox, mailbox), inArray(outreachMessages.rfcMessageId, quoted), isNotNull(outreachMessages.sentAt)))
    .limit(1);
  return byId[0] ?? (await findMessageToSender(ctx, mailbox, message));
}

/** The latest one-to-one message of the mailbox sent to the message's sender (by recipient key) before it arrived. */
async function findMessageToSender(ctx: JobsContext, mailbox: string, message: InboundMessage): Promise<MatchedMessage | undefined> {
  if (message.fromAddress === null) return undefined;
  const [bySender] = await ctx.db
    .select({ id: outreachMessages.id, scope: outreachMessages.scope, ownerId: outreachMessages.ownerId, toAddress: outreachMessages.toAddress })
    .from(outreachMessages)
    .where(
      and(
        eq(outreachMessages.mailbox, mailbox),
        eq(outreachMessages.recipientKey, getRecipientKey(message.fromAddress)),
        isNotNull(outreachMessages.sentAt),
        lte(outreachMessages.sentAt, message.receivedAt),
      ),
    )
    .orderBy(desc(outreachMessages.sentAt))
    .limit(1);
  return bySender;
}

/** The reply's own Message-ID without angle brackets, `null` when it has none or a malformed one. */
function readReplyMessageId(message: InboundMessage): string | null {
  const id = MESSAGE_ID_HEADER.exec(message.headers["message-id"]?.[0]?.trim() ?? "")?.[1];
  return id === undefined || id.length > MAX_MESSAGE_ID_LENGTH ? null : id;
}

/** The reply's sender as an answer can be addressed to it, `null` when it is not one plain address. */
function readReplySender(message: InboundMessage): string | null {
  return message.fromAddress !== null && isSingleAddress(message.fromAddress) ? message.fromAddress : null;
}

async function readKind(ctx: JobsContext, options: MailingOptions, message: InboundMessage, text: string): Promise<ReplyKind> {
  const guess = classifyReply(message, text, [...DEFAULT_OPT_OUT_PATTERNS, ...options.outreach.optOutPatterns]);
  return options.outreach.classifyReply === undefined ? guess : options.outreach.classifyReply({ message, text, guess }, ctx);
}

/**
 * Stores a message once as a reply when it is in a one-to-one conversation; true when it was new. The kind is read
 * before the item's transaction, so a slow classifier holds no lock.
 */
async function handleMessage(ctx: JobsContext, options: MailingOptions, input: { readonly source: string; readonly mailbox: string; readonly message: InboundMessage }): Promise<boolean> {
  const { message } = input;
  const matched = await findRepliedMessage(ctx, input.mailbox, message);
  const text = stripQuotedText(message.text, [...DEFAULT_QUOTE_MARKERS, ...options.outreach.quoteMarkers]).slice(0, MAX_REPLY_TEXT);
  const kind = matched === undefined ? null : await readKind(ctx, options, message, text);
  let isStored = false;
  await processSyncItem(ctx, { source: input.source, itemId: message.id }, async (itemCtx) => {
    if (matched === undefined || kind === null) return skipSyncItem();
    const replyId = randomUUID();
    const inserted = await itemCtx.db
      .insert(outreachReplies)
      .values({
        id: replyId,
        mailbox: input.mailbox,
        providerMessageId: message.id,
        messageId: matched.id,
        fromAddress: readReplySender(message),
        rfcMessageId: readReplyMessageId(message),
        kind,
        receivedAt: message.receivedAt,
        textBody: text,
        createdAt: ctx.clock.now(),
      })
      .onConflictDoNothing({ target: [outreachReplies.mailbox, outreachReplies.providerMessageId] })
      .returning({ id: outreachReplies.id });
    if (inserted.length === 0) return skipSyncItem();
    if (kind === "bounce" || kind === "opt-out") await suppressRecipient(itemCtx, matched.toAddress, kind === "bounce" ? "bounce" : "reply");
    await options.outreach.onReply?.(
      { replyId, mailbox: input.mailbox, kind, messageId: matched.id, scope: matched.scope, ownerId: matched.ownerId, receivedAt: message.receivedAt, text },
      itemCtx,
    );
    isStored = true;
    return ok();
  });
  return isStored;
}

const payloadSchema = z.object({ mailbox: z.string().optional() });

type OutreachJobPayload = z.output<typeof payloadSchema>;

/** Sends what is due from every mailbox with `pacing` (or from `payload.mailbox`): at most one message per mailbox and run. */
export function defineOutreachDispatchHandler(): JobHandler<OutreachJobPayload> {
  return defineJobHandler({
    payload: payloadSchema,
    run: async (payload, context) => {
      await dispatchOutreach(context, payload.mailbox === undefined ? {} : { mailbox: payload.mailbox });
      return ok();
    },
  });
}

/** Reads new replies of every mailbox with a `reader` (or of `payload.mailbox`). */
export function defineOutreachSyncHandler(): JobHandler<OutreachJobPayload> {
  return defineJobHandler({
    payload: payloadSchema,
    run: async (payload, context) => {
      await syncOutreachReplies(context, payload.mailbox === undefined ? {} : { mailbox: payload.mailbox });
      return ok();
    },
  });
}
