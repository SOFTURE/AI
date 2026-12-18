// The sales feed (issue #1827): `billing.sales_events` is an append-only ledger of every recorded sale change, written
// by `recordSalesEvent` inside the transaction of the change, so the feed holds exactly what committed. Another system
// (an outbound tool that sells the app) reads it oldest first through `listSalesEvents`, behind `billingFeedRoute`.
// The feed pages by (tx_id, seq) below the snapshot horizon: every transaction under it has finished, so an event
// whose transaction commits after a later one is returned later, never skipped (migration 0014).
import { users } from "@softure-ai/auth";
import { err, errorLogLabel, ok, type Err, type Ok } from "@softure-ai/core";
import type { Queryable } from "@softure-ai/db";
import { and, asc, eq, sql } from "drizzle-orm";
import type { Entitlement, EntitlementStatus, PlanPrice } from "../contract.js";
import { salesEvents, SALES_EVENT_TYPES } from "../schema.js";
import type { BillingContext } from "./entitlements.js";
import { getBillingOptions } from "./options.js";

export type SalesEventType = (typeof SALES_EVENT_TYPES)[number];

/** The invoice details a buyer typed in a request (the manual adapter). */
export interface SalesInvoice {
  readonly name: string;
  readonly taxId: string | null;
  readonly address: string;
}

export interface RecordSalesEventInput {
  readonly userId: string;
  readonly type: SalesEventType;
  readonly occurredAt: Date;
  readonly planId: string | null;
  /** What was charged, refunded, given back or granted for; null when nothing was. */
  readonly price: PlanPrice | null;
  /** The adapter (`stripe`, `manual`) and its reference (the checkout id, the manual grant's id). */
  readonly provider: { readonly name: string; readonly ref: string } | null;
  /** Where the account stands after the change. */
  readonly entitlement: Entitlement;
  readonly invoice?: SalesInvoice | null;
}

/** Whether text holds a C0 control, DEL or a C1 control: what the ledger's CHECKs refuse (as the requests' since 0006). */
function hasControlCharacter(text: string): boolean {
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code <= 0x1f || (code >= 0x7f && code <= 0x9f)) return true;
  }
  return false;
}

/**
 * The invoice details as the ledger may hold them, or null. A request stored before its printable CHECKs (migration
 * 0006, NOT VALID) may carry a control character; the grant must not fail on it, so its details stay out of the feed.
 */
export function readFeedInvoice(invoice: SalesInvoice): SalesInvoice | null {
  const fields = [invoice.name, invoice.address, invoice.taxId ?? ""];
  return fields.some(hasControlCharacter) ? null : invoice;
}

/** The provider name manual grants are recorded under. */
export const MANUAL_PROVIDER = "manual";

/** Where access ends after a change: the trial or dated paid end; null for lifetime, free and read-only. */
function getAccessEnd(entitlement: Entitlement): Date | null {
  return entitlement.status === "trial" || entitlement.status === "paid" ? entitlement.endsAt : null;
}

/**
 * Appends one event to the ledger. Call it inside the transaction that records the change, after the change, so a
 * refusal or a repeated delivery writes none. Database errors propagate (and roll the change back).
 */
export async function recordSalesEvent(tx: Queryable, input: RecordSalesEventInput): Promise<void> {
  await tx.insert(salesEvents).values({
    userId: input.userId,
    type: input.type,
    occurredAt: input.occurredAt,
    planId: input.planId,
    amount: input.price?.amount ?? null,
    currency: input.price?.currency ?? null,
    provider: input.provider?.name ?? null,
    providerRef: input.provider?.ref ?? null,
    accessStatus: input.entitlement.status,
    accessEndsAt: getAccessEnd(input.entitlement),
    invoiceName: input.invoice?.name ?? null,
    invoiceTaxId: input.invoice?.taxId ?? null,
    invoiceAddress: input.invoice?.address ?? null,
  });
}

/** One event of the feed, as another system reads it. */
export interface SalesEvent {
  /** Stable: the same event keeps its id, so a consumer that reads a page again can skip what it has. */
  readonly id: string;
  readonly type: SalesEventType;
  readonly occurredAt: Date;
  readonly accountId: string;
  /** The account's address now (read with the page, never copied). */
  readonly email: string;
  readonly planId: string | null;
  /** In the currency's minor unit; null when the event has no amount (a trial extension, lifetime without a plan). */
  readonly amount: number | null;
  readonly currency: string | null;
  readonly provider: string | null;
  readonly providerRef: string | null;
  /** Where the account stood after the change; null for an event backfilled from before the feed existed. */
  readonly access: { readonly status: EntitlementStatus; readonly endsAt: Date | null } | null;
  readonly invoice: SalesInvoice | null;
  /** The account's acquisition channel from `billing({ feed: { getAccountChannel } })`; null without one. */
  readonly channel: string | null;
}

export interface SalesEventPage {
  /** Oldest first. */
  readonly events: readonly SalesEvent[];
  /** Pass as `after` to read on: the last event's position, or the `after` given when the page is empty. */
  readonly cursor: string | null;
  /** More events are ready now; read on at once. Otherwise poll later with `cursor`. */
  readonly hasMore: boolean;
}

export const SALES_FEED_DEFAULT_LIMIT = 100;
export const SALES_FEED_MAX_LIMIT = 500;
/** A cursor is short; anything longer is refused before it is decoded. */
export const SALES_FEED_MAX_CURSOR_LENGTH = 64;
const MAX_CHANNEL_LENGTH = 200;

export interface ListSalesEventsInput {
  /** A `cursor` from an earlier page; omitted to read from the start. */
  readonly after?: string;
  /** 1 to `SALES_FEED_MAX_LIMIT`; `SALES_FEED_DEFAULT_LIMIT` when omitted. */
  readonly limit?: number;
}

export type ListSalesEventsError = "billing.feed_cursor_invalid" | "billing.feed_limit_invalid";

interface FeedPosition {
  /** Decimal text of the `xid8`. */
  readonly txId: string;
  /** Decimal text of the `bigint`. */
  readonly seq: string;
}

const CURSOR_VERSION = "v1";
const CURSOR_SHAPE = /^[A-Za-z0-9_-]+$/;
const POSITION_SHAPE = /^v1\.(0|[1-9][0-9]{0,19})\.([1-9][0-9]{0,18})$/;
const MAX_XID8 = 2n ** 64n - 1n;
const MAX_BIGINT = 2n ** 63n - 1n;

/** An opaque cursor for a position: unpadded base64url (of ASCII only), so it is safe in a query string as it is. */
export function encodeSalesCursor(position: FeedPosition): string {
  return btoa(`${CURSOR_VERSION}.${position.txId}.${position.seq}`).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

/** The ASCII text of an unpadded base64url string, or null when it is not one. */
function readBase64Url(text: string): string | null {
  if (text.length % 4 === 1) return null;
  try {
    return atob(text.replaceAll("-", "+").replaceAll("_", "/").padEnd(Math.ceil(text.length / 4) * 4, "="));
  } catch {
    // atob throws on text that is not base64: not a cursor this module issued.
    return null;
  }
}

/** The position a cursor names, or null for anything this module did not issue. */
export function decodeSalesCursor(cursor: string): FeedPosition | null {
  if (cursor.length === 0 || cursor.length > SALES_FEED_MAX_CURSOR_LENGTH || !CURSOR_SHAPE.test(cursor)) return null;
  const decoded = readBase64Url(cursor);
  const match = decoded === null ? null : POSITION_SHAPE.exec(decoded);
  if (match === null) return null;
  const [, txId, seq] = match;
  if (txId === undefined || seq === undefined || BigInt(txId) > MAX_XID8 || BigInt(seq) > MAX_BIGINT) return null;
  return { txId, seq };
}

/**
 * One page of the feed, oldest first, after `after`. Only events of finished transactions are returned (below the
 * snapshot horizon), so paging on with `cursor` returns every event exactly once, in order. An erased account's events
 * are gone. `billing.feed_cursor_invalid` for a cursor this module did not issue, `billing.feed_limit_invalid` for a
 * limit outside 1 to `SALES_FEED_MAX_LIMIT`. Database errors propagate.
 */
export async function listSalesEvents(ctx: BillingContext, input: ListSalesEventsInput = {}): Promise<Ok<SalesEventPage> | Err<ListSalesEventsError>> {
  const limit = input.limit ?? SALES_FEED_DEFAULT_LIMIT;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > SALES_FEED_MAX_LIMIT) return err("billing.feed_limit_invalid");
  const after = input.after === undefined ? null : decodeSalesCursor(input.after);
  if (input.after !== undefined && after === null) return err("billing.feed_cursor_invalid");

  const rows = await ctx.db
    .select({
      seq: sql<string>`${salesEvents.seq}::text`,
      txId: sql<string>`${salesEvents.txId}::text`,
      id: salesEvents.id,
      type: salesEvents.type,
      occurredAt: salesEvents.occurredAt,
      userId: salesEvents.userId,
      email: users.email,
      planId: salesEvents.planId,
      amount: salesEvents.amount,
      currency: salesEvents.currency,
      provider: salesEvents.provider,
      providerRef: salesEvents.providerRef,
      accessStatus: salesEvents.accessStatus,
      accessEndsAt: salesEvents.accessEndsAt,
      invoiceName: salesEvents.invoiceName,
      invoiceTaxId: salesEvents.invoiceTaxId,
      invoiceAddress: salesEvents.invoiceAddress,
    })
    .from(salesEvents)
    .innerJoin(users, eq(users.id, salesEvents.userId))
    .where(
      and(
        sql`${salesEvents.txId} < pg_snapshot_xmin(pg_current_snapshot())`,
        after === null ? undefined : sql`(${salesEvents.txId}, ${salesEvents.seq}) > (${after.txId}::xid8, ${after.seq}::bigint)`,
      ),
    )
    .orderBy(asc(salesEvents.txId), asc(salesEvents.seq))
    .limit(limit + 1);

  const page = rows.slice(0, limit);
  const channels = await resolveChannels(ctx, page.map((row) => row.userId));
  const last = page.at(-1);
  return ok({
    events: page.map((row) => ({
      id: row.id,
      type: row.type,
      occurredAt: row.occurredAt,
      accountId: row.userId,
      email: row.email,
      planId: row.planId,
      amount: row.amount,
      currency: row.currency,
      provider: row.provider,
      providerRef: row.providerRef,
      access: row.accessStatus === null ? null : { status: row.accessStatus, endsAt: row.accessEndsAt },
      invoice: row.invoiceName === null || row.invoiceAddress === null ? null : { name: row.invoiceName, taxId: row.invoiceTaxId, address: row.invoiceAddress },
      channel: channels.get(row.userId) ?? null,
    })),
    cursor: last === undefined ? (input.after ?? null) : encodeSalesCursor({ txId: last.txId, seq: last.seq }),
    hasMore: rows.length > limit,
  });
}

/**
 * The channel of each account on the page, asked once per account and one at a time (a page holds up to
 * `SALES_FEED_MAX_LIMIT` events). The resolver is the app's code: a throw or an answer that is not a short string is
 * logged by its label and read as no channel, so one broken account never fails the feed.
 */
async function resolveChannels(ctx: BillingContext, accountIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
  const resolve = getBillingOptions(ctx.config).feed.getAccountChannel;
  const channels = new Map<string, string>();
  if (resolve === undefined) return channels;
  for (const accountId of new Set(accountIds)) {
    try {
      const channel = await resolve(accountId, ctx);
      if (typeof channel === "string" && channel.length > 0 && channel.length <= MAX_CHANNEL_LENGTH) channels.set(accountId, channel);
    } catch (error) {
      console.error(`@softure-ai/billing: feed.getAccountChannel failed: ${errorLogLabel(error)}`);
    }
  }
  return channels;
}
