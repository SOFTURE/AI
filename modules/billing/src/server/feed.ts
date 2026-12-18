// The sales feed: what billing reports to another system (an app's lead tool, an accounting export), read oldest
// first after an opaque cursor. Each writer appends its events at the end of the transaction that makes the change
// (`appendFeedEvents`): it takes one transaction-level advisory lock and inserts, so the events' sequence becomes
// visible in the order it was taken and a reader that moved past an event never misses an earlier one that commits
// late. The lock is always the last one a writer takes, after the account, entitlement and row locks, so it adds no
// deadlock. The account's e-mail is read with the feed (its current address); its acquisition channel comes from the
// app's `getAccountChannel`.
import { users } from "@softure-ai/auth";
import { findUserRoles } from "@softure-ai/auth/server";
import { err, errorLogLabel, ok, type Err, type Ok, type SoftureConfig } from "@softure-ai/core";
import type { Queryable } from "@softure-ai/db";
import { asc, eq, gt, sql } from "drizzle-orm";
import type { Plan, PlanPeriod, PlanPrice } from "../contract.js";
import type { LocalizedText } from "../contract.js";
import { feedEvents, type FEED_EVENT_TYPES } from "../schema.js";
import { getAccessEndsAt, type AccessChangeInput } from "./access-changed.js";
import type { BillingContext } from "./entitlements.js";
import { getBillingOptions } from "./options.js";
import { getBillingPlans } from "./plans.js";

export type FeedEventType = (typeof FEED_EVENT_TYPES)[number];

/** The provider name of a grant an admin typed in. */
export const MANUAL_PROVIDER = "manual";

/** The scope an API token needs for the feed and plans routes; declare it in `mcpAccess({ apiTokens })`. */
export const BILLING_FEED_SCOPE = "billing:feed";

/** How many events a page holds when the caller names no limit, and the most it may ask for. */
export const BILLING_FEED_DEFAULT_LIMIT = 100;
export const BILLING_FEED_MAX_LIMIT = 500;

/** The key of the advisory lock every feed writer takes just before its insert. */
const FEED_LOCK_KEY = "billing.feed_events";

const CURSOR_PATTERN = /^f[0-9a-z]{1,12}$/;

/** The invoice details a buyer typed in, as an invoice needs them. */
export interface FeedInvoice {
  readonly name: string;
  readonly taxId: string | null;
  readonly address: string;
}

/** One event a writer appends. Money events carry the amount, provider and reference; access events the end. */
export interface FeedEventInput {
  readonly userId: string;
  readonly type: FeedEventType;
  readonly occurredAt: Date;
  readonly planId: string | null;
  readonly money?: { readonly amount: number; readonly currency: string; readonly provider: string; readonly providerReference: string };
  readonly invoice?: FeedInvoice | null;
  readonly endsAt?: Date | null;
}

/**
 * Appends events in the caller's transaction, after every other write of it (see the module comment). Nothing to
 * append takes no lock. Database errors propagate and roll the change back with it.
 */
export async function appendFeedEvents(tx: Queryable, events: readonly FeedEventInput[]): Promise<void> {
  if (events.length === 0) return;
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${FEED_LOCK_KEY}))`);
  await tx.insert(feedEvents).values(
    events.map((event) => ({
      userId: event.userId,
      type: event.type,
      occurredAt: event.occurredAt,
      planId: event.planId,
      amount: event.money?.amount ?? null,
      currency: event.money?.currency ?? null,
      provider: event.money?.provider ?? null,
      providerReference: event.money?.providerReference ?? null,
      invoiceName: event.invoice?.name ?? null,
      invoiceTaxId: event.invoice?.taxId ?? null,
      invoiceAddress: event.invoice?.address ?? null,
      endsAt: event.endsAt ?? null,
    })),
  );
}

/** The feed event of an access change, as `onAccessChanged` gets it. */
export function getAccessFeedEvent(change: AccessChangeInput, occurredAt: Date): FeedEventInput {
  return { userId: change.accountId, type: `access.${change.change}`, occurredAt, planId: change.planId, endsAt: getAccessEndsAt(change) };
}

/** Invoice details from a request's columns, or null when the buyer gave none. */
export function readFeedInvoice(row: { readonly invoiceName: string | null; readonly invoiceTaxId: string | null; readonly invoiceAddress: string | null }): FeedInvoice | null {
  if (row.invoiceName === null || row.invoiceAddress === null) return null;
  return { name: row.invoiceName, taxId: row.invoiceTaxId, address: row.invoiceAddress };
}

/** The opaque cursor after the event with this sequence number. */
export function encodeFeedCursor(seq: number): string {
  return `f${seq.toString(36)}`;
}

/** The sequence number a cursor names, or null for one this module never issued. */
export function decodeFeedCursor(cursor: string): number | null {
  if (!CURSOR_PATTERN.test(cursor)) return null;
  const seq = Number.parseInt(cursor.slice(1), 36);
  return Number.isSafeInteger(seq) && seq > 0 ? seq : null;
}

/** One event as the feed hands it out. */
export interface BillingFeedEvent {
  /** Stable: the same event has the same id on every read. */
  readonly id: string;
  readonly type: FeedEventType;
  readonly occurredAt: Date;
  readonly accountId: string;
  /** The account's current e-mail address. */
  readonly email: string;
  /** The plan of the payment, grant or refund (`LIFETIME_GRANT_PLAN_ID` for lifetime access without a plan); null for a trial extension. */
  readonly planId: string | null;
  /** Money events: what was paid, refunded or given back, in the currency's minor unit; null for access events. */
  readonly amount: number | null;
  readonly currency: string | null;
  /** `stripe`, another adapter's name, or `manual`; null for access events. */
  readonly provider: string | null;
  /** The provider's checkout id (a Stripe Checkout Session) or the manual grant's id; null for access events. */
  readonly providerReference: string | null;
  /** The invoice details of a manual payment that answered an invoice request; null otherwise. */
  readonly invoice: FeedInvoice | null;
  /** Access events: the first instant the access the change is about no longer covers; null otherwise. */
  readonly endsAt: Date | null;
  /** The account's acquisition channel from `billing({ getAccountChannel })`; null without one. */
  readonly channel: string | null;
}

export interface BillingFeedPage {
  readonly events: readonly BillingFeedEvent[];
  /** Pass it as `after` to read on; the given cursor (or null) when the page is empty. */
  readonly cursor: string | null;
  /** Whether more events follow right now. */
  readonly hasMore: boolean;
}

export interface ReadBillingFeedInput {
  /** The cursor of an earlier page; null or omitted for the first event. */
  readonly after?: string | null;
  /** 1 to `BILLING_FEED_MAX_LIMIT`; `BILLING_FEED_DEFAULT_LIMIT` when omitted. */
  readonly limit?: number;
}

export type ReadBillingFeedError = "billing.feed_cursor_invalid" | "billing.feed_limit_invalid";

/**
 * A page of the feed, oldest first, after the cursor. Reading from any cursor again gives the same events with the
 * same ids, so a consumer may re-read. An account erased meanwhile has left the feed. Database errors propagate.
 */
export async function readBillingFeed(ctx: BillingContext, input: ReadBillingFeedInput = {}): Promise<Ok<BillingFeedPage> | Err<ReadBillingFeedError>> {
  const limit = input.limit ?? BILLING_FEED_DEFAULT_LIMIT;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > BILLING_FEED_MAX_LIMIT) return err("billing.feed_limit_invalid");
  const after = input.after ?? null;
  const afterSeq = after === null ? 0 : decodeFeedCursor(after);
  if (afterSeq === null) return err("billing.feed_cursor_invalid");

  const rows = await ctx.db
    .select({ event: feedEvents, email: users.email })
    .from(feedEvents)
    .innerJoin(users, eq(users.id, feedEvents.userId))
    .where(gt(feedEvents.seq, afterSeq))
    .orderBy(asc(feedEvents.seq))
    .limit(limit + 1);
  const page = rows.slice(0, limit);
  const channels = await resolveChannels(ctx, new Set(page.map((row) => row.event.userId)));
  const events = page.map(({ event, email }): BillingFeedEvent => ({
    id: event.id,
    type: event.type,
    occurredAt: event.occurredAt,
    accountId: event.userId,
    email,
    planId: event.planId,
    amount: event.amount,
    currency: event.currency,
    provider: event.provider,
    providerReference: event.providerReference,
    invoice: readFeedInvoice(event),
    endsAt: event.endsAt,
    channel: channels.get(event.userId) ?? null,
  }));
  const last = page.at(-1);
  return ok({ events, cursor: last === undefined ? after : encodeFeedCursor(last.event.seq), hasMore: rows.length > limit });
}

/** Each account's channel from the app's resolver, once per account; a failing resolver gives null and logs its label. */
async function resolveChannels(ctx: BillingContext, accountIds: ReadonlySet<string>): Promise<ReadonlyMap<string, string | null>> {
  const resolve = getBillingOptions(ctx.config).getAccountChannel;
  const channels = new Map<string, string | null>();
  if (resolve === undefined) return channels;
  for (const accountId of accountIds) {
    try {
      channels.set(accountId, (await resolve(accountId, ctx)) ?? null);
    } catch (error) {
      console.error(`@softure-ai/billing: getAccountChannel failed for a feed page: ${errorLogLabel(error)}`);
      channels.set(accountId, null);
    }
  }
  return channels;
}

/** One configured plan as the plans route hands it out, so a consumer never hard-codes a product's prices. */
export interface FeedPlan {
  readonly id: string;
  readonly name: LocalizedText;
  readonly price: PlanPrice;
  readonly period: PlanPeriod;
}

/** The plans `billing({ plans })` declares, in their order. */
export function getFeedPlans(config: SoftureConfig): readonly FeedPlan[] {
  return getBillingPlans(config).map((plan: Plan) => ({ id: plan.id, name: plan.name, price: plan.price, period: plan.period }));
}

/** Whether the account holds the role of `billing({ adminRole })`, from its role rows and `adminEmails`. */
export async function isBillingAdmin(ctx: BillingContext, userId: string): Promise<boolean> {
  const [account] = await ctx.db.select({ id: users.id, email: users.email }).from(users).where(eq(users.id, userId));
  if (account === undefined) return false;
  return (await findUserRoles(ctx, account)).has(getBillingOptions(ctx.config).adminRole);
}
