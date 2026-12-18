// Plans an admin grants by hand (the manual adapter's second half): each grant is recorded in
// `billing.manual_grants` with what it added, who granted it and the request it answered, so a
// mistaken one is revoked by taking back only that, and an account's history lists it beside its
// provider payments; lifetime access is granted the same way without a plan. Locks follow
// `refundPayment`'s order (account, then the entitlement, then the grant or request row), so none
// of them deadlock. A grant pins the account's derived row before it
// locks it, so its lifetime check holds even before the account's first change.
import { users } from "@softure-ai/auth";
import { err, ok, type Err, type Ok } from "@softure-ai/core";
import { and, desc, eq } from "drizzle-orm";
import type { AdminErrorCode, BillingErrorCode, Entitlement, PaymentGrant, Plan, PlanPrice } from "../contract.js";
import { findPlan, LIFETIME_GRANT_PLAN_ID } from "../plans.js";
import { entitlements, manualGrants, paymentRequests, payments, trialExtensions } from "../schema.js";
import { notifyAccessChanged } from "./access-changed.js";
import { changeEntitlement, findEntitlementRecord, pinEntitlementRow, type BillingContext } from "./entitlements.js";
import { appendFeedEvents, getAccessFeedEvent, MANUAL_PROVIDER, readFeedInvoice, type FeedEventInput, type FeedInvoice } from "./feed.js";
import { getGrantColumns, readGrant } from "./payments.js";
import { applyPlan, getBillingPlans, type AppliedPlan } from "./plans.js";
import { findOpenRequest, getClosedRequestColumns, readPrice } from "./requests.js";
import { hasActiveManualLifetime, hasPaidLifetimePayment, lockEntitlementRow, takeBackGrant } from "./take-back.js";
import { isUserId, isUuid } from "./user-id.js";

export interface GrantPlanManuallyInput {
  readonly userId: string;
  readonly planId: string;
  /** The admin who grants; null for a grant without one (a script). */
  readonly adminId: string | null;
  /** The open request this grant answers; it is closed in the same transaction. */
  readonly requestId?: string;
}

export interface ManualGrantResult {
  readonly grantId: string;
  /** Where the account stands after the grant. */
  readonly entitlement: Entitlement;
}

export type GrantPlanManuallyError = "billing.plan_unknown" | "billing.account_unknown" | "billing.lifetime_active" | "billing.request_closed";

export interface GrantLifetimeManuallyInput {
  readonly userId: string;
  /** The admin who grants; null for a grant without one (a script). */
  readonly adminId: string | null;
}

export type GrantLifetimeManuallyError = "billing.account_unknown" | "billing.lifetime_active";

/** What a manual grant gives: one payment of a declared plan, or lifetime access that needs no plan. */
type ManualGrantTarget = { readonly kind: "plan"; readonly plan: Plan } | { readonly kind: "lifetime" };

interface RecordManualGrantInput {
  readonly userId: string;
  readonly adminId: string | null;
  readonly requestId?: string;
  readonly target: ManualGrantTarget;
}

/**
 * Grants one payment of a plan by hand and records it, in one transaction: a paid period that
 * starts when the account's current access ends, or lifetime access. Refuses an account that has
 * lifetime access already, and a request that is no longer open; every refusal writes nothing.
 * Database errors propagate.
 */
export async function grantPlanManually(ctx: BillingContext, input: GrantPlanManuallyInput): Promise<Ok<ManualGrantResult> | Err<GrantPlanManuallyError>> {
  const plan = findPlan(getBillingPlans(ctx.config), input.planId);
  if (plan === undefined) return err("billing.plan_unknown");
  if (!isUserId(input.userId)) return err("billing.account_unknown");
  if (input.requestId !== undefined && !isUuid(input.requestId)) return err("billing.request_closed");
  return recordManualGrant(ctx, { userId: input.userId, adminId: input.adminId, ...(input.requestId === undefined ? {} : { requestId: input.requestId }), target: { kind: "plan", plan } });
}

/**
 * Grants lifetime access by hand without a plan (for an app whose plans are all dated: the owner's
 * own account, a complimentary one) and records it like a plan grant, under
 * `LIFETIME_GRANT_PLAN_ID` and without a price, so it is in the account's history and can be
 * revoked there. Refuses an account that has lifetime access already; a refusal writes nothing.
 * Database errors propagate.
 */
export async function grantLifetimeManually(ctx: BillingContext, input: GrantLifetimeManuallyInput): Promise<Ok<ManualGrantResult> | Err<GrantLifetimeManuallyError>> {
  if (!isUserId(input.userId)) return err("billing.account_unknown");
  const granted = await recordManualGrant(ctx, { userId: input.userId, adminId: input.adminId, target: { kind: "lifetime" } });
  if (granted.ok) return granted;
  const { error } = granted;
  if (error === "billing.account_unknown" || error === "billing.lifetime_active") return err(error);
  // No plan is looked up and no request is given.
  throw new Error(`@softure-ai/billing: granting lifetime access by hand failed with ${error}`);
}

async function applyLifetime(ctx: BillingContext, userId: string): Promise<Ok<AppliedPlan> | Err<BillingErrorCode>> {
  const changed = await changeEntitlement(ctx, userId, { type: "grant_lifetime" });
  return changed.ok ? ok({ entitlement: changed.value, grant: { kind: "lifetime" } }) : changed;
}

async function recordManualGrant(ctx: BillingContext, input: RecordManualGrantInput): Promise<Ok<ManualGrantResult> | Err<GrantPlanManuallyError>> {
  const { target } = input;
  const planId = target.kind === "plan" ? target.plan.id : LIFETIME_GRANT_PLAN_ID;
  const granted = await ctx.db.transaction(async (tx): Promise<Ok<ManualGrantResult> | Err<GrantPlanManuallyError>> => {
    const now = ctx.clock.now();
    // A shared lock: the account cannot be deleted before the grant below.
    const [account] = await tx.select({ createdAt: users.createdAt }).from(users).where(eq(users.id, input.userId)).for("key share");
    if (account === undefined) return err("billing.account_unknown");
    // The entitlement pinned and locked before the check, so a lifetime granted meanwhile is seen
    // here, also by a grant that started before the account had a row.
    const isPinned = await pinEntitlementRow({ ...ctx, db: tx }, { userId: input.userId, accountCreatedAt: account.createdAt, now });
    await lockEntitlementRow(tx, input.userId);
    const record = await findEntitlementRecord({ ...ctx, db: tx }, input.userId);
    if (record?.isLifetime === true) return err("billing.lifetime_active");

    // The price the grant is for: what its request quoted, else the plan's price now; none for a
    // lifetime granted without a plan.
    let price: PlanPrice | null = target.kind === "plan" ? target.plan.price : null;
    let invoice: FeedInvoice | null = null;
    if (input.requestId !== undefined) {
      // The invoice details for the feed, read before the close below clears them; the update re-checks the request.
      const [open] = await tx
        .select({ invoiceName: paymentRequests.invoiceName, invoiceTaxId: paymentRequests.invoiceTaxId, invoiceAddress: paymentRequests.invoiceAddress })
        .from(paymentRequests)
        .where(and(eq(paymentRequests.id, input.requestId), eq(paymentRequests.userId, input.userId), eq(paymentRequests.status, "open")));
      invoice = open === undefined ? null : readFeedInvoice(open);
      const [closed] = await tx
        .update(paymentRequests)
        .set(getClosedRequestColumns("granted", now))
        .where(and(eq(paymentRequests.id, input.requestId), eq(paymentRequests.userId, input.userId), eq(paymentRequests.status, "open")))
        .returning();
      // The request was granted or dismissed meanwhile, or is another account's: undo the pin, so
      // the refusal writes nothing (the row is this transaction's, nobody else has seen it).
      if (closed === undefined) {
        if (isPinned) await tx.delete(entitlements).where(eq(entitlements.userId, input.userId));
        return err("billing.request_closed");
      }
      price = readPrice(closed.amount, closed.currency) ?? price;
    }

    const applied = target.kind === "plan" ? await applyPlan({ ...ctx, db: tx }, input.userId, planId) : await applyLifetime({ ...ctx, db: tx }, input.userId);
    // The plan and the locked account were checked above, and a grant always ends later.
    if (!applied.ok) throw new Error(`@softure-ai/billing: granting "${planId}" by hand failed with ${applied.error}`);
    const { grant } = applied.value;
    // A plan grant always adds a period of at least a day, or lifetime access.
    if (grant === null) throw new Error(`@softure-ai/billing: "${planId}" was granted by hand but added nothing`);
    const [row] = await tx
      .insert(manualGrants)
      .values({
        userId: input.userId,
        planId,
        requestId: input.requestId ?? null,
        grantedBy: input.adminId,
        grantedAt: now,
        ...getGrantColumns(grant),
        grantKind: grant.kind,
        status: "active",
        amount: price?.amount ?? null,
        currency: price?.currency ?? null,
      })
      .returning();
    if (row === undefined) throw new Error("@softure-ai/billing: recording a manual grant returned no row");
    const { entitlement } = applied.value;
    // A grant with a price is a sale; lifetime access given without a plan only changes access.
    const events: FeedEventInput[] = [];
    if (price !== null) {
      const money = { amount: price.amount, currency: price.currency, provider: MANUAL_PROVIDER, providerReference: row.id };
      events.push({ userId: input.userId, type: "payment.recorded", occurredAt: now, planId, money, invoice });
    }
    events.push(getAccessFeedEvent({ accountId: input.userId, change: "granted", planId, entitlement }, now));
    await appendFeedEvents(tx, events);
    return ok({ grantId: row.id, entitlement });
  });
  if (granted.ok) await notifyAccessChanged(ctx, { accountId: input.userId, change: "granted", planId, entitlement: granted.value.entitlement });
  return granted;
}

export interface GrantPaymentRequestInput {
  readonly requestId: string;
  readonly adminId: string | null;
}

/** Grants the plan an open request asked for and closes the request (`grantPlanManually`). */
export async function grantPaymentRequest(ctx: BillingContext, input: GrantPaymentRequestInput): Promise<Ok<ManualGrantResult> | Err<GrantPlanManuallyError>> {
  const request = await findOpenRequest(ctx.db, input.requestId);
  if (request === undefined) return err("billing.request_closed");
  return grantPlanManually(ctx, { userId: request.userId, planId: request.planId, adminId: input.adminId, requestId: input.requestId });
}

export interface RevokeManualGrantInput {
  readonly grantId: string;
  readonly adminId: string | null;
}

/**
 * Revokes a manual grant and takes back what it added, in one transaction: a period loses its
 * unused days (later periods move back), a lifetime ends unless another active manual lifetime or a
 * paid lifetime payment still gives it. `billing.grant_revoked` when it was revoked before or never
 * existed. Database errors propagate.
 */
export async function revokeManualGrant(ctx: BillingContext, input: RevokeManualGrantInput): Promise<Ok<Entitlement> | Err<Extract<AdminErrorCode, "billing.grant_revoked">>> {
  if (!isUuid(input.grantId)) return err("billing.grant_revoked");
  const taken = await ctx.db.transaction(async (tx): Promise<Err<"billing.grant_revoked"> | Ok<{ userId: string; planId: string; entitlement: Entitlement }>> => {
    const now = ctx.clock.now();
    const [found] = await tx.select({ userId: manualGrants.userId }).from(manualGrants).where(eq(manualGrants.id, input.grantId));
    if (found === undefined) return err("billing.grant_revoked");
    // The account first (the lock order of every change), the entitlement, then the conditional update.
    await tx.select({ id: users.id }).from(users).where(eq(users.id, found.userId)).for("key share");
    await lockEntitlementRow(tx, found.userId);
    const [revoked] = await tx
      .update(manualGrants)
      .set({ status: "revoked", revokedAt: now, revokedBy: input.adminId })
      .where(and(eq(manualGrants.id, input.grantId), eq(manualGrants.status, "active")))
      .returning();
    // Revoked by a concurrent click, or erased with the account in the meantime.
    if (revoked === undefined) return err("billing.grant_revoked");
    const { entitlement } = await takeBackGrant(
      { ...ctx, db: tx },
      {
        userId: found.userId,
        grant: readGrant(revoked),
        now,
        hasOtherLifetime: async () => (await hasActiveManualLifetime(tx, found.userId, revoked.id)) || (await hasPaidLifetimePayment(tx, found.userId)),
      },
    );
    const events: FeedEventInput[] = [];
    if (revoked.amount !== null && revoked.currency !== null) {
      const money = { amount: revoked.amount, currency: revoked.currency, provider: MANUAL_PROVIDER, providerReference: revoked.id };
      events.push({ userId: found.userId, type: "payment.refunded", occurredAt: now, planId: revoked.planId, money });
    }
    events.push(getAccessFeedEvent({ accountId: found.userId, change: "refunded", planId: revoked.planId, entitlement }, now));
    await appendFeedEvents(tx, events);
    return ok({ userId: found.userId, planId: revoked.planId, entitlement });
  });
  if (!taken.ok) return taken;
  const { userId, planId, entitlement } = taken.value;
  await notifyAccessChanged(ctx, { accountId: userId, change: "refunded", planId, entitlement });
  return ok(entitlement);
}

/**
 * One line of an account's history: a grant typed in by an admin, a payment a provider reported, or
 * a trial an admin extended.
 */
export type AccountHistoryEntry =
  | {
      readonly source: "manual";
      readonly id: string;
      readonly planId: string;
      readonly at: Date;
      readonly grant: PaymentGrant;
      readonly status: "active" | "revoked";
      readonly revokedAt: Date | null;
      /** Whether it answered an invoice request. */
      readonly isFromRequest: boolean;
      /** What it was granted for; null for a grant recorded before prices were. */
      readonly price: PlanPrice | null;
    }
  | {
      readonly source: "provider";
      readonly id: string;
      readonly provider: string;
      readonly planId: string;
      readonly at: Date;
      /** Null for a payment recorded before grants were. */
      readonly grant: PaymentGrant | null;
      readonly amount: number;
      readonly currency: string;
      readonly status: "paid" | "refunded";
      readonly refundedAt: Date | null;
      /** The total refunded so far: part of `amount` while the payment is still paid. */
      readonly refundedAmount: number;
    }
  | {
      readonly source: "trial";
      readonly id: string;
      /** When it was extended. */
      readonly at: Date;
      /** The trial end before and after the extension (first instants no longer covered). */
      readonly previousEndsAt: Date;
      readonly endsAt: Date;
    };

/** How many entries of each source the history reads. */
export const ACCOUNT_HISTORY_LIMIT = 100;

/** The account's manual grants, provider payments and trial extensions, newest first. Database errors propagate. */
export async function getAccountHistory(ctx: Pick<BillingContext, "db">, userId: string): Promise<readonly AccountHistoryEntry[]> {
  if (!isUserId(userId)) return [];
  const grantRows = await ctx.db
    .select()
    .from(manualGrants)
    .where(eq(manualGrants.userId, userId))
    .orderBy(desc(manualGrants.grantedAt), desc(manualGrants.id))
    .limit(ACCOUNT_HISTORY_LIMIT);
  const paymentRows = await ctx.db
    .select()
    .from(payments)
    .where(eq(payments.userId, userId))
    .orderBy(desc(payments.paidAt), desc(payments.id))
    .limit(ACCOUNT_HISTORY_LIMIT);
  const extensionRows = await ctx.db
    .select()
    .from(trialExtensions)
    .where(eq(trialExtensions.userId, userId))
    .orderBy(desc(trialExtensions.extendedAt), desc(trialExtensions.id))
    .limit(ACCOUNT_HISTORY_LIMIT);
  const entries: AccountHistoryEntry[] = [];
  for (const row of grantRows) {
    const grant = readGrant(row);
    // The CHECK on manual_grants requires a complete grant on every row.
    if (grant === null) throw new Error(`@softure-ai/billing: manual grant ${row.id} has no grant recorded`);
    entries.push({ source: "manual", id: row.id, planId: row.planId, at: row.grantedAt, grant, status: row.status, revokedAt: row.revokedAt, isFromRequest: row.requestId !== null, price: readPrice(row.amount, row.currency) });
  }
  for (const row of paymentRows) {
    entries.push({
      source: "provider",
      id: row.id,
      provider: row.provider,
      planId: row.planId,
      at: row.paidAt,
      grant: readGrant(row),
      amount: row.amount,
      currency: row.currency,
      status: row.status,
      refundedAt: row.refundedAt,
      refundedAmount: row.refundedAmount,
    });
  }
  for (const row of extensionRows) {
    entries.push({ source: "trial", id: row.id, at: row.extendedAt, previousEndsAt: row.previousEndsAt, endsAt: row.endsAt });
  }
  return entries.sort((first, second) => second.at.getTime() - first.at.getTime());
}
