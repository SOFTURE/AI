// The dispatcher: once a minute (a jobs schedule) it sends at most one message per mailbox, when a slot of the
// mailbox's day has passed that the day has not used yet. The claim runs in one transaction under a lock per mailbox,
// so two workers never spend one slot twice. Before a claim, follow-ups whose thread got an answer are skipped and
// follow-ups of a message that will never go out are cancelled. Each message's `Message-ID` is fixed when it is
// queued: a claim left behind by a crash is resolved by asking the mailbox whether it sent that message, and the
// message is sent again only when it did not.
import { isSuppressed } from "@softure-ai/mailing/server";
import { and, count, eq, lt, min, sql } from "drizzle-orm";
import type { MailboxFailure, MailboxProvider, OutboundContext, OutboundErrorCode } from "../contract.js";
import { buildRawMessage, parseMailbox } from "../mime.js";
import type { MailboxOptions } from "../options.js";
import { countDaysBetween, getDayCap, getDueCount, getLocalMoment } from "../pacing.js";
import { messages } from "../schema.js";
import { getOutboundOptions } from "./options.js";

/** The longest a message waits after the mailbox was unavailable, when the mailbox named no wait. */
const MAX_BACKOFF_SECONDS = 60 * 60;
/** How far a follow-up chain is followed for the `References` header. */
const MAX_REFERENCES = 20;

/** What one run did for one mailbox. */
export interface MailboxDispatch {
  readonly mailboxId: string;
  /** The message sent in this run, if any. */
  readonly sent: string | null;
  /** Messages closed as rejected (refused, suppressed, unavailable too often). */
  readonly rejected: number;
  /** Follow-ups skipped because their thread got an answer, or cancelled because their first message never went out. */
  readonly skipped: number;
  /** Claims left by a crash that the mailbox had sent (closed as sent) or had not (queued again). */
  readonly recovered: number;
  /** Why the mailbox stopped sending in this run: unavailable or refused. */
  readonly halted: Extract<OutboundErrorCode, "outbound.unavailable" | "outbound.mailbox_refused"> | null;
}

interface ClaimedMessage {
  readonly id: string;
  readonly toAddress: string;
  readonly subject: string;
  readonly textBody: string;
  readonly htmlBody: string | null;
  readonly followsId: string | null;
  readonly rfcMessageId: string;
  readonly attempts: number;
}

/** Sends what is due now from every mailbox, or from the one named. Throws on a database failure. */
export async function dispatchDue(ctx: OutboundContext, options: { readonly mailbox?: string } = {}): Promise<MailboxDispatch[]> {
  const mailboxes = getOutboundOptions(ctx.config).mailboxes.filter((mailbox) => options.mailbox === undefined || mailbox.id === options.mailbox);
  const results: MailboxDispatch[] = [];
  for (const mailbox of mailboxes) results.push(await dispatchMailbox(ctx, mailbox));
  return results;
}

async function dispatchMailbox(ctx: OutboundContext, mailbox: MailboxOptions): Promise<MailboxDispatch> {
  const recovered = await recoverStaleClaims(ctx, mailbox);
  if (!recovered.ok) return { mailboxId: mailbox.id, sent: null, rejected: 0, skipped: 0, recovered: recovered.count, halted: recovered.halted };
  const skipped = await settleFollowUps(ctx, mailbox.id);
  let rejected = 0;
  for (;;) {
    const claimed = await claimNext(ctx, mailbox);
    if (claimed === null) return { mailboxId: mailbox.id, sent: null, rejected, skipped, recovered: recovered.count, halted: null };
    const outcome = await sendClaimed(ctx, mailbox, claimed);
    if (outcome === "sent") return { mailboxId: mailbox.id, sent: claimed.id, rejected, skipped, recovered: recovered.count, halted: null };
    if (outcome === "rejected") {
      // A refused or suppressed message used no slot: the next one may take it in the same run.
      rejected += 1;
      continue;
    }
    return { mailboxId: mailbox.id, sent: null, rejected, skipped, recovered: recovered.count, halted: outcome };
  }
}

type RecoveryResult = { readonly ok: true; readonly count: number } | { readonly ok: false; readonly count: number; readonly halted: MailboxDispatch["halted"] };

/** Resolves claims older than `staleClaimMs`: sent when the mailbox has their `Message-ID`, queued again when not. */
async function recoverStaleClaims(ctx: OutboundContext, mailbox: MailboxOptions): Promise<RecoveryResult> {
  const staleBefore = new Date(ctx.clock.now().getTime() - getOutboundOptions(ctx.config).staleClaimMs);
  const stale = await ctx.db
    .select({ id: messages.id, rfcMessageId: messages.rfcMessageId, toAddress: messages.toAddress, attempts: messages.attempts, claimedAt: messages.claimedAt })
    .from(messages)
    .where(and(eq(messages.mailbox, mailbox.id), eq(messages.status, "claimed"), lt(messages.claimedAt, staleBefore)));
  let recovered = 0;
  for (const row of stale) {
    const found = await mailbox.provider.findSentMessage(ctx, { messageId: row.rfcMessageId, to: row.toAddress, sentAfter: row.claimedAt ?? staleBefore });
    if (!found.ok) return { ok: false, count: recovered, halted: toHalt(found) };
    const fence = and(eq(messages.id, row.id), eq(messages.status, "claimed"), eq(messages.attempts, row.attempts));
    if (found.value === null) {
      await ctx.db.update(messages).set({ status: "queued", claimedAt: null }).where(fence);
    } else {
      const sentAt = row.claimedAt ?? ctx.clock.now();
      await ctx.db
        .update(messages)
        .set({
          status: "sent",
          sentAt,
          sentOn: getLocalMoment(sentAt, mailbox.timeZone).date,
          providerMessageId: found.value.id,
          providerThreadId: found.value.threadId,
          rfcMessageId: found.value.messageId ?? row.rfcMessageId,
        })
        .where(fence);
    }
    recovered += 1;
  }
  return { ok: true, count: recovered };
}

/**
 * Before a claim: a queued follow-up whose thread got a reply, opt-out or bounce is skipped (when it asked for it), and
 * one whose first message was rejected, skipped or cancelled is cancelled. Returns how many it closed.
 */
async function settleFollowUps(ctx: OutboundContext, mailboxId: string): Promise<number> {
  const replied = await ctx.db.execute<{ id: string }>(sql`
    update outbound.messages as f set status = 'skipped', reason = 'outbound.thread_replied'
    from outbound.messages as p
    where f.follows_id = p.id and f.mailbox = ${mailboxId} and f.status = 'queued' and f.skip_if_replied
      and p.provider_thread_id is not null
      and exists (
        select 1 from outbound.replies as r join outbound.messages as m on m.id = r.message_id
        where m.mailbox = p.mailbox and m.provider_thread_id = p.provider_thread_id and r.kind in ('reply', 'opt-out', 'bounce')
      )
    returning f.id`);
  const orphaned = await ctx.db.execute<{ id: string }>(sql`
    update outbound.messages as f set status = 'cancelled'
    from outbound.messages as p
    where f.follows_id = p.id and f.mailbox = ${mailboxId} and f.status = 'queued' and p.status in ('rejected', 'skipped', 'cancelled')
    returning f.id`);
  return replied.rows.length + orphaned.rows.length;
}

/** Claims the oldest due message when a slot is free, in one transaction under the mailbox's lock; `null` when none. */
async function claimNext(ctx: OutboundContext, mailbox: MailboxOptions): Promise<ClaimedMessage | null> {
  return ctx.db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`outbound:${mailbox.id}`}, 0))`);
    const now = ctx.clock.now();
    const moment = getLocalMoment(now, mailbox.timeZone);
    const firstRows = await tx.select({ first: min(messages.sentOn) }).from(messages).where(and(eq(messages.mailbox, mailbox.id), eq(messages.status, "sent")));
    const first = firstRows[0]?.first ?? null;
    const usedRows = await tx
      .select({ used: count() })
      .from(messages)
      .where(and(eq(messages.mailbox, mailbox.id), sql`(${messages.status} = 'claimed' or (${messages.status} = 'sent' and ${messages.sentOn} = ${moment.date}))`));
    const dayCap = getDayCap({ dailyCap: mailbox.dailyCap, warmup: mailbox.warmup, daysSinceFirstSend: first === null ? null : countDaysBetween(first, moment.date) });
    const due = getDueCount({ mailboxId: mailbox.id, moment, window: mailbox.window, dayCap, minGapMinutes: mailbox.minGapMinutes, usedToday: usedRows[0]?.used ?? 0 });
    if (due === 0) return null;
    const rows = await tx.execute<{ id: string }>(sql`
      select m.id from outbound.messages as m
      left join outbound.messages as p on p.id = m.follows_id
      where m.mailbox = ${mailbox.id} and m.status = 'queued' and m.not_before <= ${now}
        and (m.follows_id is null or p.status = 'sent')
      order by m.not_before, m.created_at
      limit 1
      for update of m skip locked`);
    const id = rows.rows[0]?.id;
    if (id === undefined) return null;
    const claimed = await tx
      .update(messages)
      .set({ status: "claimed", claimedAt: now, attempts: sql`${messages.attempts} + 1` })
      .where(eq(messages.id, id))
      .returning({
        id: messages.id,
        toAddress: messages.toAddress,
        subject: messages.subject,
        textBody: messages.textBody,
        htmlBody: messages.htmlBody,
        followsId: messages.followsId,
        rfcMessageId: messages.rfcMessageId,
        attempts: messages.attempts,
      });
    return claimed[0] ?? null;
  });
}

interface ThreadContext {
  readonly threadId: string | undefined;
  readonly references: readonly string[];
}

/** The thread a follow-up goes into and the `Message-ID`s of its chain, oldest first. */
async function readThreadContext(ctx: OutboundContext, followsId: string | null): Promise<ThreadContext> {
  const references: string[] = [];
  let threadId: string | undefined;
  let next = followsId;
  while (next !== null && references.length < MAX_REFERENCES) {
    const rows = await ctx.db
      .select({ rfcMessageId: messages.rfcMessageId, followsId: messages.followsId, providerThreadId: messages.providerThreadId })
      .from(messages)
      .where(eq(messages.id, next))
      .limit(1);
    const row = rows[0];
    if (row === undefined) break;
    references.unshift(row.rfcMessageId);
    threadId ??= row.providerThreadId ?? undefined;
    next = row.followsId;
  }
  return { threadId, references };
}

function withSignature(text: string, signature: string | undefined): string {
  return signature === undefined ? text : `${text}\n\n-- \n${signature}`;
}

function toHalt(failure: MailboxFailure): MailboxDispatch["halted"] {
  return failure.error === "outbound.mailbox_refused" ? "outbound.mailbox_refused" : "outbound.unavailable";
}

/** Sends a claimed message and records the outcome, fenced by its attempt. */
async function sendClaimed(ctx: OutboundContext, mailbox: MailboxOptions, message: ClaimedMessage): Promise<"sent" | "rejected" | NonNullable<MailboxDispatch["halted"]>> {
  const fence = and(eq(messages.id, message.id), eq(messages.status, "claimed"), eq(messages.attempts, message.attempts));
  if (await isSuppressed(ctx, message.toAddress)) {
    await ctx.db.update(messages).set({ status: "rejected", reason: "outbound.suppressed" }).where(fence);
    return "rejected";
  }
  const thread = await readThreadContext(ctx, message.followsId);
  const from = parseMailbox(mailbox.from) ?? { name: null, address: mailbox.from };
  const raw = buildRawMessage({
    from,
    to: message.toAddress,
    subject: message.subject,
    text: withSignature(message.textBody, mailbox.signature),
    html: message.htmlBody,
    messageId: message.rfcMessageId,
    date: ctx.clock.now(),
    inReplyTo: thread.references.at(-1) ?? null,
    references: thread.references,
  });
  const result = await sendRaw(mailbox.provider, ctx, raw, thread.threadId);
  const now = ctx.clock.now();
  if (result.ok) {
    await ctx.db
      .update(messages)
      .set({
        status: "sent",
        sentAt: now,
        sentOn: getLocalMoment(now, mailbox.timeZone).date,
        providerMessageId: result.value.id,
        providerThreadId: result.value.threadId,
        // The header the message really went out with (Gmail replaces the module's): follow-ups and replies use it.
        rfcMessageId: result.value.messageId ?? message.rfcMessageId,
      })
      .where(fence);
    return "sent";
  }
  if (result.error === "outbound.rejected") {
    await ctx.db.update(messages).set({ status: "rejected", reason: "outbound.rejected" }).where(fence);
    return "rejected";
  }
  if (result.error === "outbound.mailbox_refused") {
    // The mailbox, not the message, failed: the attempt is given back and the message waits for the fix.
    await ctx.db.update(messages).set({ status: "queued", claimedAt: null, attempts: message.attempts - 1 }).where(fence);
    return "outbound.mailbox_refused";
  }
  const maxAttempts = getOutboundOptions(ctx.config).maxAttempts;
  if (message.attempts >= maxAttempts) {
    await ctx.db.update(messages).set({ status: "rejected", reason: "outbound.unavailable" }).where(fence);
    return "outbound.unavailable";
  }
  const waitSeconds = result.retryAfterSeconds ?? Math.min(60 * 2 ** (message.attempts - 1), MAX_BACKOFF_SECONDS);
  await ctx.db
    .update(messages)
    .set({ status: "queued", claimedAt: null, notBefore: new Date(now.getTime() + waitSeconds * 1000) })
    .where(fence);
  return "outbound.unavailable";
}

function sendRaw(provider: MailboxProvider, ctx: OutboundContext, raw: string, threadId: string | undefined) {
  return provider.send(ctx, threadId === undefined ? { raw } : { raw, threadId });
}

/** A mailbox's day: its cap, what it sent, what is due now and what waits. */
export interface SendBudget {
  readonly mailboxId: string;
  /** The local date in the mailbox's time zone. */
  readonly date: string;
  readonly dayCap: number;
  readonly sentToday: number;
  /** Messages the dispatcher may send now (it sends one per run). */
  readonly dueNow: number;
  /** Messages waiting in the queue. */
  readonly queued: number;
}

/** The mailbox's day as the dispatcher sees it now. `null` for an unknown mailbox. Throws on a database failure. */
export async function getSendBudget(ctx: OutboundContext, mailboxId: string): Promise<SendBudget | null> {
  const mailbox = getOutboundOptions(ctx.config).mailboxes.find((candidate) => candidate.id === mailboxId);
  if (mailbox === undefined) return null;
  const moment = getLocalMoment(ctx.clock.now(), mailbox.timeZone);
  const rows = await ctx.db
    .select({
      first: min(messages.sentOn),
      sentToday: sql<number>`count(*) filter (where ${messages.status} = 'sent' and ${messages.sentOn} = ${moment.date})`.mapWith(Number),
      claimed: sql<number>`count(*) filter (where ${messages.status} = 'claimed')`.mapWith(Number),
      queued: sql<number>`count(*) filter (where ${messages.status} = 'queued')`.mapWith(Number),
    })
    .from(messages)
    .where(eq(messages.mailbox, mailbox.id));
  const row = rows[0];
  const first = row?.first ?? null;
  const sentToday = row?.sentToday ?? 0;
  const dayCap = getDayCap({ dailyCap: mailbox.dailyCap, warmup: mailbox.warmup, daysSinceFirstSend: first === null ? null : countDaysBetween(first, moment.date) });
  const dueNow = getDueCount({ mailboxId: mailbox.id, moment, window: mailbox.window, dayCap, minGapMinutes: mailbox.minGapMinutes, usedToday: sentToday + (row?.claimed ?? 0) });
  return { mailboxId: mailbox.id, date: moment.date, dayCap, sentToday, dueNow, queued: row?.queued ?? 0 };
}

