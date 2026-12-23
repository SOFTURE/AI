// The one-to-one dispatcher: run once a minute (a jobs schedule), it sends at most one message per mailbox, when a
// slot of the mailbox's day has passed that the day has not used yet. The claim runs in one transaction under a lock
// per mailbox, so two workers never spend one slot twice. Before a claim, follow-ups whose conversation got an answer
// are skipped, and follow-ups of a message that will never go out are cancelled. The send goes through the delivery
// ledger (`deliverOnce`, scope `outreach:<scope>`): a claim a crash left behind is retaken there, and the provider is
// asked for the mail before it is sent again.
import { and, count, eq, min, or, sql } from "drizzle-orm";
import { TRANSACTIONAL_KIND, type MailingErrorCode, type OutgoingMail } from "../contract.js";
import { countDaysBetween, getDayCap, getDayOff, getDueCount, getLocalMoment, type DayOff } from "../pacing.js";
import { deliveries, outreachMessages, outreachReplies } from "../schema.js";
import { deliverOnce, type HaltingErrorCode } from "./deliveries.js";
import { getMailingModule, getMailingOptions } from "./options.js";
import type { MailboxPacingInput } from "../options.js";
import { listOutreachMailboxIds, OUTREACH_SCOPE_PREFIX, resolveOutreachMailbox, type OutreachContext, type OutreachMailbox } from "./outreach.js";
import { isSuppressed } from "./suppressions.js";

/** The longest a message waits after its provider was unavailable, when the provider named no wait. */
const MAX_BACKOFF_SECONDS = 60 * 60;
/** How far a follow-up chain is followed for the `References` header. */
const MAX_REFERENCES = 20;
/** How many refused messages one run of a mailbox gets past before it stops; a refusal uses no slot. */
const MAX_CLAIMS_PER_RUN = 25;

type Mailbox = OutreachMailbox;

/** Why a mailbox stopped sending in a run: its provider is unavailable, refuses the account, or another sender holds the mail. */
export type OutreachHalt = HaltingErrorCode | "mailing.unavailable" | "mailing.delivery_in_flight";

/** What one run did for one mailbox. */
export interface OutreachDispatch {
  readonly mailbox: string;
  /** The message sent in this run, if any. */
  readonly sent: string | null;
  /** Messages closed as rejected (suppressed, refused, unavailable too often, uncertain). */
  readonly rejected: number;
  /** Follow-ups skipped because their conversation got an answer, or cancelled because their first message never went out. */
  readonly skipped: number;
  /** Why the mailbox stopped sending in this run; `null` when nothing stopped it. */
  readonly halted: OutreachHalt | null;
}

interface ClaimedMessage {
  readonly id: string;
  readonly scope: string;
  readonly recipientKey: string;
  readonly toAddress: string;
  readonly fromAddress: string | null;
  readonly subject: string;
  readonly textBody: string;
  readonly htmlBody: string | null;
  readonly followsId: string | null;
  readonly answersId: string | null;
  readonly rfcMessageId: string;
  readonly attempts: number;
}

type SendResult = "sent" | "rejected" | OutreachHalt;

/**
 * Which mailboxes a run serves: every mailbox with `pacing`, or the one named. `pacing` (only with `mailbox`) is that
 * mailbox's pacing for this run instead of `outreach.resolvePacing` and the static one; the cap and the warm-up are
 * still counted per mailbox id.
 */
export type DispatchOutreachOptions = { readonly mailbox?: string; readonly pacing?: undefined } | { readonly mailbox: string; readonly pacing: MailboxPacingInput };

/**
 * Sends what is due now from every mailbox with `pacing`, or from the one named. Throws on a database failure and for
 * an invalid run-time pacing.
 */
export async function dispatchOutreach(ctx: OutreachContext, options: DispatchOutreachOptions = {}): Promise<OutreachDispatch[]> {
  const ids = listOutreachMailboxIds(ctx).filter((id) => options.mailbox === undefined || id === options.mailbox);
  const results: OutreachDispatch[] = [];
  for (const id of ids) {
    const mailbox = await resolveOutreachMailbox(ctx, id, options.pacing);
    if (mailbox !== null) results.push(await dispatchMailbox(ctx, id, mailbox));
  }
  return results;
}

async function dispatchMailbox(ctx: OutreachContext, id: string, mailbox: Mailbox): Promise<OutreachDispatch> {
  const skipped = await settleFollowUps(ctx, id);
  let rejected = 0;
  for (let claims = 0; claims < MAX_CLAIMS_PER_RUN; claims += 1) {
    const claimed = await claimNext(ctx, id, mailbox);
    if (claimed === null) break;
    const outcome = await sendClaimed(ctx, id, mailbox, claimed);
    if (outcome === "sent") return { mailbox: id, sent: claimed.id, rejected, skipped, halted: null };
    if (outcome !== "rejected") return { mailbox: id, sent: null, rejected, skipped, halted: outcome };
    // A refused or suppressed message used no slot: the next one may take it in the same run.
    rejected += 1;
  }
  return { mailbox: id, sent: null, rejected, skipped, halted: null };
}

/**
 * Before a claim: a queued follow-up whose conversation got a reply, an opt-out or a bounce is skipped (when it asked
 * for it; an answer only for one stored after the reply it answers, by storage then arrival), and one whose first message was rejected, skipped or cancelled is cancelled. Returns how many it closed.
 */
async function settleFollowUps(ctx: OutreachContext, mailbox: string): Promise<number> {
  const replied = await ctx.db.execute<{ id: string }>(sql`
    update mailing.outreach_messages as f set status = 'skipped', reason = 'mailing.thread_replied'
    from mailing.outreach_messages as p
    where f.follows_id = p.id and f.mailbox = ${mailbox} and f.status = 'queued' and f.skip_if_replied
      and p.provider_thread_id is not null
      and exists (
        select 1 from mailing.outreach_replies as r join mailing.outreach_messages as m on m.id = r.message_id
        where m.mailbox = p.mailbox and m.provider_thread_id = p.provider_thread_id and r.kind in ('reply', 'opt-out', 'bounce')
          and (f.answers_id is null or exists (
            select 1 from mailing.outreach_replies as a
            where a.id = f.answers_id and (r.created_at, r.received_at) > (a.created_at, a.received_at)
          ))
      )
    returning f.id`);
  const orphaned = await ctx.db.execute<{ id: string }>(sql`
    update mailing.outreach_messages as f set status = 'cancelled'
    from mailing.outreach_messages as p
    where f.follows_id = p.id and f.mailbox = ${mailbox} and f.status = 'queued' and p.status in ('rejected', 'skipped', 'cancelled')
    returning f.id`);
  return replied.rows.length + orphaned.rows.length;
}

/** The mailbox's cap today: its warm-up step counted from its first one-to-one send, or its daily cap. */
async function readDay(db: OutreachContext["db"], input: { readonly id: string; readonly mailbox: Mailbox; readonly date: string }) {
  const firstRows = await db
    .select({ first: min(outreachMessages.sentOn) })
    .from(outreachMessages)
    .where(and(eq(outreachMessages.mailbox, input.id), eq(outreachMessages.status, "sent")));
  const first = firstRows[0]?.first ?? null;
  const { pacing } = input.mailbox;
  return getDayCap({ dailyCap: pacing.dailyCap, warmup: pacing.warmup, daysSinceFirstSend: first === null ? null : countDaysBetween(first, input.date) });
}

/**
 * Whole minutes since the mailbox's last send or live claim (on any day), `null` when it has neither: the gap the
 * next claim waits for.
 */
async function readMinutesSinceLastSend(db: OutreachContext["db"], input: { readonly id: string; readonly now: Date; readonly staleBefore: Date }): Promise<number | null> {
  const rows = await db
    .select({
      last: sql<Date | string | null>`greatest(max(${outreachMessages.sentAt}), max(${outreachMessages.claimedAt}) filter (where ${outreachMessages.status} = 'claimed' and ${outreachMessages.claimedAt} >= ${input.staleBefore}))`,
    })
    .from(outreachMessages)
    .where(eq(outreachMessages.mailbox, input.id));
  const last = rows[0]?.last ?? null;
  if (last === null) return null;
  const lastMs = new Date(last).getTime();
  return Math.max(Math.floor((input.now.getTime() - lastMs) / 60_000), 0);
}

/**
 * Claims the oldest due message when a slot is free, in one transaction under the mailbox's lock; `null` when none. A
 * claim older than `staleClaimMs` (a crash between claim and outcome) is claimed again: the ledger decides whether its
 * mail still goes out.
 */
async function claimNext(ctx: OutreachContext, id: string, mailbox: Mailbox): Promise<ClaimedMessage | null> {
  return ctx.db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`mailing.outreach:${id}`}, 0))`);
    const now = ctx.clock.now();
    const staleBefore = new Date(now.getTime() - getMailingOptions(ctx.config).staleClaimMs);
    const moment = getLocalMoment(now, mailbox.pacing.timeZone);
    const dayCap = await readDay(tx, { id, mailbox, date: moment.date });
    const usedRows = await tx
      .select({ used: count() })
      .from(outreachMessages)
      .where(
        and(
          eq(outreachMessages.mailbox, id),
          or(and(eq(outreachMessages.status, "claimed"), sql`${outreachMessages.claimedAt} >= ${staleBefore}`), and(eq(outreachMessages.status, "sent"), eq(outreachMessages.sentOn, moment.date))),
        ),
      );
    const { pacing } = mailbox;
    const minutesSinceLastSend = await readMinutesSinceLastSend(tx, { id, now, staleBefore });
    const due = getDueCount({ mailboxId: id, moment, window: pacing.window, holidays: pacing.holidays, dayCap, minGapMinutes: pacing.minGapMinutes, usedToday: usedRows[0]?.used ?? 0, minutesSinceLastSend });
    if (due === 0) return null;
    const rows = await tx.execute<{ id: string }>(sql`
      select m.id from mailing.outreach_messages as m
      left join mailing.outreach_messages as p on p.id = m.follows_id
      where m.mailbox = ${id} and m.not_before <= ${now}
        and (m.status = 'queued' or (m.status = 'claimed' and m.claimed_at < ${staleBefore}))
        and (m.follows_id is null or p.status = 'sent')
      order by m.not_before, m.created_at
      limit 1
      for update of m skip locked`);
    const next = rows.rows[0]?.id;
    if (next === undefined) return null;
    const claimed = await tx
      .update(outreachMessages)
      .set({ status: "claimed", claimedAt: now, attempts: sql`${outreachMessages.attempts} + 1` })
      .where(eq(outreachMessages.id, next))
      .returning({
        id: outreachMessages.id,
        scope: outreachMessages.scope,
        recipientKey: outreachMessages.recipientKey,
        toAddress: outreachMessages.toAddress,
        fromAddress: outreachMessages.fromAddress,
        subject: outreachMessages.subject,
        textBody: outreachMessages.textBody,
        htmlBody: outreachMessages.htmlBody,
        followsId: outreachMessages.followsId,
        answersId: outreachMessages.answersId,
        rfcMessageId: outreachMessages.rfcMessageId,
        attempts: outreachMessages.attempts,
      });
    return claimed[0] ?? null;
  });
}

interface ThreadContext {
  readonly threadId: string | undefined;
  /** The chain's `Message-ID`s without angle brackets, oldest first. */
  readonly references: readonly string[];
}

/** The answered reply's own `Message-ID` and the address its conversation started with. */
interface AnsweredReply {
  readonly rfcMessageId: string | null;
  readonly firstRecipient: string;
}

async function readAnsweredReply(ctx: OutreachContext, answersId: string): Promise<AnsweredReply | undefined> {
  const rows = await ctx.db
    .select({ rfcMessageId: outreachReplies.rfcMessageId, firstRecipient: outreachMessages.toAddress })
    .from(outreachReplies)
    .innerJoin(outreachMessages, eq(outreachMessages.id, outreachReplies.messageId))
    .where(eq(outreachReplies.id, answersId))
    .limit(1);
  return rows[0];
}

/**
 * The conversation a follow-up goes into and the `Message-ID`s of its chain, oldest first; an answer's chain ends with
 * the reply it answers, so `In-Reply-To` names that reply.
 */
async function readThreadContext(ctx: OutreachContext, input: { readonly followsId: string | null; readonly answered: AnsweredReply | undefined }): Promise<ThreadContext> {
  const { followsId } = input;
  const references: string[] = [];
  let threadId: string | undefined;
  let next = followsId;
  while (next !== null && references.length < MAX_REFERENCES) {
    const rows = await ctx.db
      .select({ rfcMessageId: outreachMessages.rfcMessageId, followsId: outreachMessages.followsId, providerThreadId: outreachMessages.providerThreadId })
      .from(outreachMessages)
      .where(eq(outreachMessages.id, next))
      .limit(1);
    const row = rows[0];
    if (row === undefined) break;
    references.unshift(row.rfcMessageId);
    threadId ??= row.providerThreadId ?? undefined;
    next = row.followsId;
  }
  const replyId = input.answered?.rfcMessageId ?? null;
  if (replyId !== null && !references.includes(replyId)) references.push(replyId);
  return { threadId, references: references.slice(-MAX_REFERENCES) };
}

function buildMail(id: string, message: ClaimedMessage, thread: ThreadContext): OutgoingMail {
  const last = thread.references.at(-1);
  const headers = last === undefined ? undefined : { "In-Reply-To": `<${last}>`, References: thread.references.map((reference) => `<${reference}>`).join(" ") };
  return {
    mailbox: id,
    to: message.toAddress,
    subject: message.subject,
    text: message.textBody,
    ...(message.htmlBody === null ? {} : { html: message.htmlBody }),
    kind: TRANSACTIONAL_KIND,
    ...(thread.threadId === undefined ? {} : { threadId: thread.threadId }),
    ...(headers === undefined ? {} : { headers }),
  };
}

/** The provider's id of a delivery an earlier run closed as sent, from the ledger; `null` for an imported row. */
async function readLedgerMessageId(ctx: OutreachContext, message: ClaimedMessage): Promise<string | null> {
  const rows = await ctx.db
    .select({ providerMessageId: deliveries.providerMessageId })
    .from(deliveries)
    .where(and(eq(deliveries.scope, `${OUTREACH_SCOPE_PREFIX}${message.scope}`), eq(deliveries.recipientKey, message.recipientKey), eq(deliveries.status, "sent")))
    .limit(1);
  return rows[0]?.providerMessageId ?? null;
}

/** Stands for the provider's id of a mail the ledger has as sent without one (an imported delivery). */
const IMPORTED_MESSAGE_ID = "imported";

/**
 * The configuration with mailbox `id` sending from `from`, for the one send of a message with its own sender
 * (`queueOutreach({ from })`): the route stays the mailbox's provider, and `OutgoingMail` never carries an address.
 */
function withMailboxFrom(config: OutreachContext["config"], id: string, from: string): OutreachContext["config"] {
  const module = getMailingModule(config);
  const options = getMailingOptions(config);
  const mailboxes = options.mailboxes ?? {};
  const mailbox = mailboxes[id];
  if (mailbox === undefined) return config;
  const routed = { ...module, options: { ...options, mailboxes: { ...mailboxes, [id]: { ...mailbox, from } } } };
  return { ...config, modules: config.modules.map((candidate) => (candidate === module ? routed : candidate)) };
}

/** Sends a claimed message through the ledger and records the outcome, fenced by its attempt. */
async function sendClaimed(ctx: OutreachContext, id: string, mailbox: Mailbox, message: ClaimedMessage): Promise<SendResult> {
  const fence = and(eq(outreachMessages.id, message.id), eq(outreachMessages.status, "claimed"), eq(outreachMessages.attempts, message.attempts));
  const reject = async (reason: MailingErrorCode | "mailing.delivery_uncertain"): Promise<"rejected"> => {
    await ctx.db.update(outreachMessages).set({ status: "rejected", reason }).where(fence);
    return "rejected";
  };
  // One-to-one mail is transactional (no list footer), so the ledger does not check the suppression list: this does.
  if (await isSuppressed(ctx, message.toAddress)) return reject("mailing.suppressed");
  // An answer also stops when the address its conversation started with opted out or bounced since it was queued.
  const answered = message.answersId === null ? undefined : await readAnsweredReply(ctx, message.answersId);
  if (answered !== undefined && (await isSuppressed(ctx, answered.firstRecipient))) return reject("mailing.suppressed");

  const thread = await readThreadContext(ctx, { followsId: message.followsId, answered });
  const sendCtx = message.fromAddress === null ? ctx : { ...ctx, config: withMailboxFrom(ctx.config, id, message.fromAddress) };
  const outcome = await deliverOnce(sendCtx, { scope: `${OUTREACH_SCOPE_PREFIX}${message.scope}`, mail: buildMail(id, message, thread) });
  const now = ctx.clock.now();
  const markSent = async (sent: { readonly id: string; readonly threadId?: string; readonly messageId?: string }): Promise<"sent"> => {
    await ctx.db
      .update(outreachMessages)
      .set({
        status: "sent",
        sentAt: now,
        sentOn: getLocalMoment(now, mailbox.pacing.timeZone).date,
        providerMessageId: sent.id,
        // A follow-up's provider may not name the conversation: it stays the one the chain started.
        providerThreadId: sent.threadId ?? thread.threadId ?? null,
        // The header the mail really went out with (Gmail replaces the module's): follow-ups answer it.
        rfcMessageId: sent.messageId ?? message.rfcMessageId,
      })
      .where(fence);
    return "sent";
  };
  const requeue = async (input: { readonly waitSeconds: number; readonly giveAttemptBack: boolean }): Promise<void> => {
    await ctx.db
      .update(outreachMessages)
      .set({ status: "queued", claimedAt: null, notBefore: new Date(now.getTime() + input.waitSeconds * 1000), ...(input.giveAttemptBack ? { attempts: message.attempts - 1 } : {}) })
      .where(fence);
  };

  switch (outcome.status) {
    case "sent":
      return markSent(outcome);
    case "done": {
      // An earlier run sent it and crashed before recording it here: the ledger has the provider's id, not the thread.
      if (outcome.outcome === "rejected") return reject("mailing.rejected");
      return markSent({ id: (await readLedgerMessageId(ctx, message)) ?? IMPORTED_MESSAGE_ID });
    }
    case "rejected":
      return reject(outcome.reason);
    case "uncertain":
      // The ledger cannot tell whether the mail went out; only an operator may send it again.
      return reject("mailing.delivery_uncertain");
    case "in-flight":
      await requeue({ waitSeconds: 60, giveAttemptBack: true });
      return "mailing.delivery_in_flight";
    case "retry-later":
      await requeue({ waitSeconds: outcome.retryAfterSeconds ?? Math.min(60 * 2 ** (message.attempts - 1), MAX_BACKOFF_SECONDS), giveAttemptBack: false });
      return "mailing.unavailable";
    case "halted":
      // The account, not the message, failed: the attempt is given back and the message waits for the fix.
      await requeue({ waitSeconds: outcome.retryAfterSeconds ?? 0, giveAttemptBack: true });
      return outcome.reason;
  }
}

/** A mailbox's day: its cap, what it sent, what is due now and what waits. */
export interface OutreachBudget {
  readonly mailbox: string;
  /** The local date in the mailbox's time zone. */
  readonly date: string;
  /** Why the day sends nothing (its weekday is outside the window, or a holiday), or `null` on a sending day. */
  readonly dayOff: DayOff | null;
  /** The day's cap: 0 on a day off, else the warm-up step's cap or `dailyCap`. */
  readonly dayCap: number;
  readonly sentToday: number;
  /** Messages the dispatcher may send now (it sends one per run); 0 until `minGapMinutes` passed since the last send. */
  readonly dueNow: number;
  /** Messages waiting in the queue. */
  readonly queued: number;
}

/**
 * The mailbox's day as the dispatcher sees it now, with this run's pacing (`options.pacing`, else
 * `outreach.resolvePacing`, else the static one); `null` for a mailbox without `pacing`. Throws on a database failure
 * and for an invalid run-time pacing.
 */
export async function getOutreachBudget(ctx: OutreachContext, id: string, options: { readonly pacing?: MailboxPacingInput } = {}): Promise<OutreachBudget | null> {
  const mailbox = await resolveOutreachMailbox(ctx, id, options.pacing);
  if (mailbox === null) return null;
  const now = ctx.clock.now();
  const staleBefore = new Date(now.getTime() - getMailingOptions(ctx.config).staleClaimMs);
  const moment = getLocalMoment(now, mailbox.pacing.timeZone);
  const rows = await ctx.db
    .select({
      sentToday: sql<number>`count(*) filter (where ${outreachMessages.status} = 'sent' and ${outreachMessages.sentOn} = ${moment.date})`.mapWith(Number),
      claimed: sql<number>`count(*) filter (where ${outreachMessages.status} = 'claimed' and ${outreachMessages.claimedAt} >= ${staleBefore})`.mapWith(Number),
      queued: sql<number>`count(*) filter (where ${outreachMessages.status} = 'queued')`.mapWith(Number),
    })
    .from(outreachMessages)
    .where(eq(outreachMessages.mailbox, id));
  const row = rows[0];
  const sentToday = row?.sentToday ?? 0;
  const { pacing } = mailbox;
  const dayOff = getDayOff({ moment, window: pacing.window, holidays: pacing.holidays });
  const dayCap = dayOff === null ? await readDay(ctx.db, { id, mailbox, date: moment.date }) : 0;
  const minutesSinceLastSend = await readMinutesSinceLastSend(ctx.db, { id, now, staleBefore });
  const dueNow = getDueCount({ mailboxId: id, moment, window: pacing.window, holidays: pacing.holidays, dayCap, minGapMinutes: pacing.minGapMinutes, usedToday: sentToday + (row?.claimed ?? 0), minutesSinceLastSend });
  return { mailbox: id, date: moment.date, dayOff, dayCap, sentToday, dueNow, queued: row?.queued ?? 0 };
}
