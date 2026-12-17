// What the admin page reads about one-to-one mail: per mailbox today's budget and the last reply sync, the queue newest
// first, and the latest replies with the message they answer. Reads only; cancelling is `cancelOutreach`.
import type { ReplyKind } from "../contract.js";
import { desc, eq, sql } from "drizzle-orm";
import { outreachMessages, outreachReplies, outreachSyncs, type OutreachStatus, type OutreachSyncOutcome } from "../schema.js";
import { getMailingOptions } from "./options.js";
import type { OutreachContext } from "./outreach.js";
import { getOutreachBudget, type OutreachBudget } from "./outreach-dispatch.js";

/** Characters of a reply's text the page shows. */
export const REPLY_EXCERPT_LENGTH = 200;
const MAX_LIST_LIMIT = 500;

export const OUTREACH_STATUSES: readonly OutreachStatus[] = ["queued", "claimed", "sent", "rejected", "skipped", "cancelled"];

/** How the last reply sync of a mailbox ended. */
export interface OutreachSyncState {
  readonly syncedAt: Date;
  readonly outcome: OutreachSyncOutcome;
  /** The last sync that found its history point expired, so messages in between were not read; null when none did. */
  readonly gapAt: Date | null;
}

/** One mailbox that sends or reads one-to-one mail. */
export interface OutreachMailboxOverview {
  readonly mailbox: string;
  readonly from: string;
  /** Today's numbers; null for a mailbox without `pacing`, which takes no one-to-one mail. */
  readonly budget: OutreachBudget | null;
  /** Whether the mailbox has a `reader`, so its replies are synced. */
  readonly readsReplies: boolean;
  /** The last reply sync; null before the first one (or without a reader). */
  readonly sync: OutreachSyncState | null;
}

/** One message of the queue, without its content. */
export interface OutreachQueueItem {
  readonly id: string;
  readonly mailbox: string;
  readonly scope: string;
  readonly toAddress: string;
  readonly status: OutreachStatus;
  readonly isFollowUp: boolean;
  readonly notBefore: Date;
  readonly attempts: number;
  /** Why it was rejected or skipped: a `mailing.*` code. */
  readonly reason: string | null;
  readonly sentAt: Date | null;
  readonly createdAt: Date;
}

/** One reply with the message whose conversation it is in. */
export interface OutreachReplyItem {
  readonly id: string;
  readonly mailbox: string;
  readonly kind: ReplyKind;
  readonly receivedAt: Date;
  /** The start of the reply's text, at most `REPLY_EXCERPT_LENGTH` characters. */
  readonly excerpt: string;
  readonly messageId: string;
  readonly scope: string;
  readonly toAddress: string;
}

export interface ListOutreachQueueOptions {
  /** Only messages in this state. */
  readonly status?: OutreachStatus;
  /** At most this many, 1 to 500. Default 100. */
  readonly limit?: number;
}

function clampLimit(limit: number | undefined, fallback: number): number {
  if (limit === undefined || !Number.isFinite(limit)) return fallback;
  return Math.min(MAX_LIST_LIMIT, Math.max(1, Math.trunc(limit)));
}

/** Every mailbox with `pacing` or a `reader`, in the order of the options. Throws on a database failure. */
export async function getOutreachOverview(ctx: OutreachContext): Promise<OutreachMailboxOverview[]> {
  const mailboxes = Object.entries(getMailingOptions(ctx.config).mailboxes ?? {}).filter(([, mailbox]) => mailbox.pacing !== undefined || mailbox.reader !== undefined);
  if (mailboxes.length === 0) return [];
  const syncRows = await ctx.db.select().from(outreachSyncs);
  const syncs = new Map(syncRows.map((row) => [row.mailbox, { syncedAt: row.syncedAt, outcome: row.outcome, gapAt: row.gapAt }]));
  const overview: OutreachMailboxOverview[] = [];
  for (const [id, mailbox] of mailboxes) {
    overview.push({
      mailbox: id,
      from: mailbox.from,
      budget: mailbox.pacing === undefined ? null : await getOutreachBudget(ctx, id),
      readsReplies: mailbox.reader !== undefined,
      sync: syncs.get(id) ?? null,
    });
  }
  return overview;
}

/** The queue, newest first, optionally of one state. Throws on a database failure. */
export async function listOutreachQueue(ctx: OutreachContext, options: ListOutreachQueueOptions = {}): Promise<OutreachQueueItem[]> {
  const rows = await ctx.db
    .select({
      id: outreachMessages.id,
      mailbox: outreachMessages.mailbox,
      scope: outreachMessages.scope,
      toAddress: outreachMessages.toAddress,
      status: outreachMessages.status,
      followsId: outreachMessages.followsId,
      notBefore: outreachMessages.notBefore,
      attempts: outreachMessages.attempts,
      reason: outreachMessages.reason,
      sentAt: outreachMessages.sentAt,
      createdAt: outreachMessages.createdAt,
    })
    .from(outreachMessages)
    .where(options.status === undefined ? undefined : eq(outreachMessages.status, options.status))
    .orderBy(desc(outreachMessages.createdAt), desc(outreachMessages.id))
    .limit(clampLimit(options.limit, 100));
  return rows.map(({ followsId, ...row }) => ({ ...row, isFollowUp: followsId !== null }));
}

/** The latest replies, newest first. Throws on a database failure. */
export async function listOutreachReplies(ctx: OutreachContext, options: { readonly limit?: number } = {}): Promise<OutreachReplyItem[]> {
  return ctx.db
    .select({
      id: outreachReplies.id,
      mailbox: outreachReplies.mailbox,
      kind: outreachReplies.kind,
      receivedAt: outreachReplies.receivedAt,
      excerpt: sql<string>`left(${outreachReplies.textBody}, ${REPLY_EXCERPT_LENGTH})`,
      messageId: outreachReplies.messageId,
      scope: outreachMessages.scope,
      toAddress: outreachMessages.toAddress,
    })
    .from(outreachReplies)
    .innerJoin(outreachMessages, eq(outreachMessages.id, outreachReplies.messageId))
    .orderBy(desc(outreachReplies.receivedAt), desc(outreachReplies.id))
    .limit(clampLimit(options.limit, 50));
}

/** Whether a value names a message state, e.g. a filter from the page's query. */
export function isOutreachStatus(value: unknown): value is OutreachStatus {
  return typeof value === "string" && (OUTREACH_STATUSES as readonly string[]).includes(value);
}
