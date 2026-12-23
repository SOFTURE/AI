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
// Every sync stores how it ended per mailbox (`mailing.outreach_syncs`), which the admin page shows.
import { randomUUID } from "node:crypto";
import { ok } from "@softure-ai/core";
import { defineJobHandler, skipSyncItem, type JobHandler } from "@softure-ai/jobs";
import { advanceSyncCursor, getSyncCursor, processSyncItem, type JobsContext } from "@softure-ai/jobs/server";
import { and, desc, eq, inArray, isNotNull, lte } from "drizzle-orm";
import { z } from "zod";
import type { InboundMessage, MailboxReader, ReadFailure, ReplyKind } from "../contract.js";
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
/** Reads a `<local@domain>` in a bounce's text one by one; bounded, so a long line costs linear time. */
const MESSAGE_ID_IN_TEXT = /<([^<>@\s]{1,200}@[^<>@\s]{1,200})>/g;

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
  /** True when the stored point was too old: the sync started again from now and messages in between were not read. */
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
  if (changes.status === "cursor_expired") {
    const current = await mailbox.reader.getCursor({ signal: AbortSignal.timeout(options.timeoutMs) });
    if (current.status !== "ok") return { ...summary, failed: current.status };
    await advanceSyncCursor(ctx, { source, from: cursor, to: current.cursor });
    return { ...summary, gap: true };
  }
  if (changes.status !== "ok") return { ...summary, failed: changes.status };

  const ownAddress = parseMailbox(mailbox.from).address.toLowerCase();
  let read = 0;
  let stored = 0;
  for (const messageId of changes.messageIds) {
    const fetched = await mailbox.reader.getMessage(messageId, { signal: AbortSignal.timeout(options.timeoutMs) });
    if (fetched.status === "gone") continue;
    if (fetched.status !== "ok") return { ...summary, read, stored, failed: fetched.status };
    read += 1;
    if (fetched.message.fromAddress === ownAddress) continue;
    if (await handleMessage(ctx, options, { source, mailbox: mailbox.id, message: fetched.message })) stored += 1;
  }
  await advanceSyncCursor(ctx, { source, from: cursor, to: changes.cursor });
  return { ...summary, read, stored, hasMore: changes.hasMore };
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
      .values({ id: replyId, mailbox: input.mailbox, providerMessageId: message.id, messageId: matched.id, kind, receivedAt: message.receivedAt, textBody: text, createdAt: ctx.clock.now() })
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
