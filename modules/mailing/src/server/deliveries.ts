// The delivery ledger (mailing.deliveries): a mail goes out at most once per scope and recipient.
// The sender claims the row in one conditional upsert before it calls the provider, then closes it
// with one outcome. A claim left behind by a crash is taken over once it is stale, and the mail is
// sent again with the same idempotency key, so the provider folds it into the first send. A claim
// older than the provider keeps that key is "uncertain": it is taken over only when the operator
// says so. A failure about the sending account (refused key, spent quota) closes nothing: the
// claim goes back, attempt included, so fixing the account and re-running loses no recipient.
import { type ModuleContext } from "@softure-ai/core";
import type { Queryable } from "@softure-ai/db";
import { and, eq, gte, lt, or, sql, type SQL } from "drizzle-orm";
import { isMailKind } from "../address.js";
import { HALTING_ERROR_CODES, TRANSACTIONAL_KIND, type MailingErrorCode, type OutgoingMail } from "../contract.js";
import { DEFAULT_MAX_ATTEMPTS, DEFAULT_STALE_CLAIM_MS, DEFAULT_UNCERTAIN_CLAIM_MS } from "../options.js";
import { getRecipientGroup } from "../recipient-groups.js";
import { deliveries } from "../schema.js";
import { getMailingOptions, getOwnDomains } from "./options.js";
import { findSentMail, resolveSender, sendMail } from "./send-mail.js";
import { isSuppressed } from "./suppressions.js";
import { getRecipientKey } from "./unsubscribe-link.js";
import { validateMail } from "./validate-mail.js";

export type DeliveryContext = ModuleContext<Queryable>;

export { DEFAULT_MAX_ATTEMPTS, DEFAULT_STALE_CLAIM_MS, DEFAULT_UNCERTAIN_CLAIM_MS };

const MAX_SCOPE_LENGTH = 128;
const SCOPE = /^[a-z0-9][a-z0-9._:-]*$/;

export interface Delivery {
  /**
   * What the mail is about, unique per recipient: `campaign:<id>` for campaigns (set by
   * `sendCampaign`), `<module>.<event>:<entity>` for lifecycle mail, e.g.
   * `billing.trial-ending:sub_42`. Lowercase letters, digits and `._:-`, at most 128 characters.
   */
  readonly scope: string;
  /** The mail. Its `kind` is stored with the row; the idempotency key comes from the ledger. */
  readonly mail: OutgoingMail;
  /** The campaign the delivery belongs to; its scope must then be `campaign:<id>`. */
  readonly campaignId?: string;
}

export interface DeliverOptions {
  /** Default: the module's `staleClaimMs` (15 minutes). */
  readonly staleClaimMs?: number;
  /** Default: the module's `uncertainClaimMs` (23 hours). */
  readonly uncertainClaimMs?: number;
  /**
   * Takes over uncertain claims too (older than `uncertainClaimMs`), accepting that their mail may arrive twice.
   * An operator's decision, e.g. `softure-mail campaign --resend-uncertain`. Default false.
   */
  readonly retakeUncertain?: boolean;
  /**
   * Claims before `mailing.unavailable` closes the delivery as rejected; `null` never closes it. Default: the module's
   * `maxAttempts` (5).
   */
  readonly maxAttempts?: number | null;
}

/** The codes that stop a run: the sending account, not the mail, is the problem. */
export type HaltingErrorCode = "mailing.provider_refused" | "mailing.quota_exceeded";

/**
 * Why a run of many deliveries (`runDeliveries`, `sendCampaign`) stopped early: the account cannot send
 * (`HaltingErrorCode`), or the provider answered `retry-later` (`mailing.unavailable`: down, timed out or rate
 * limited) and the run stops on it.
 */
export type RunHaltReason = HaltingErrorCode | "mailing.unavailable";

/** Why a run stopped early, with the provider's HTTP status when it gave one. */
export interface RunHalt {
  readonly reason: RunHaltReason;
  readonly httpStatus?: number;
}

/** Why a run stops after this outcome: at `halted`, and at `retry-later` when it stops on it; `null` to go on. */
export function getRunHalt(outcome: DeliveryOutcome, stopOnRetryLater: boolean): RunHalt | null {
  if (outcome.status !== "halted" && !(stopOnRetryLater && outcome.status === "retry-later")) return null;
  const reason = outcome.status === "halted" ? outcome.reason : "mailing.unavailable";
  return outcome.httpStatus === undefined ? { reason } : { reason, httpStatus: outcome.httpStatus };
}

export type DeliveryOutcome =
  /** Sent now; `id` is the provider's message id. */
  | { readonly status: "sent"; readonly id: string; readonly threadId?: string; readonly messageId?: string }
  /** Refused now, for good (suppressed, rejected, invalid, or unavailable too many times). */
  | { readonly status: "rejected"; readonly reason: MailingErrorCode; readonly httpStatus?: number }
  /** An earlier run already closed this delivery; nothing was sent. */
  | { readonly status: "done"; readonly outcome: "sent" | "rejected" }
  /** Another sender holds a fresh claim; nothing was sent. */
  | { readonly status: "in-flight" }
  /**
   * A claim older than `uncertainClaimMs` is open: its mail may have gone out. Nothing was sent; only
   * `retakeUncertain` sends it again.
   */
  | { readonly status: "uncertain" }
  /**
   * The provider was unavailable; the claim is released for a later run. `retryAfterSeconds` is the wait the provider
   * asked for, when it named one.
   */
  | { readonly status: "retry-later"; readonly httpStatus?: number; readonly retryAfterSeconds?: number }
  /**
   * The provider refused the account or its quota is spent: the claim is released, its attempt given back. Stop
   * sending (every other mail fails the same way) and run again once the account can send.
   */
  | { readonly status: "halted"; readonly reason: HaltingErrorCode; readonly httpStatus?: number; readonly retryAfterSeconds?: number };

/**
 * Sends `delivery.mail` unless the ledger already has an outcome (or a fresh claim) for its scope
 * and recipient, and records the outcome. Throws on a database failure (after a send, the claim
 * stays open and becomes stale, so a later run re-sends with the same idempotency key), for a
 * malformed scope or kind, and when `sendMail` throws.
 */
export async function deliverOnce(ctx: DeliveryContext, delivery: Delivery, options: DeliverOptions = {}): Promise<DeliveryOutcome> {
  const windows = resolveClaimWindows(ctx, options);
  const maxAttempts = options.maxAttempts === undefined ? getMailingOptions(ctx.config).maxAttempts : options.maxAttempts;
  const kind = delivery.mail.kind ?? TRANSACTIONAL_KIND;
  assertDelivery(delivery, kind);

  const recipientKey = getRecipientKey(delivery.mail.to);
  const key = { scope: delivery.scope, recipientKey };
  const recipientGroup = getRecipientGroup(delivery.mail.to, { groups: getMailingOptions(ctx.config).recipientGroups, ownDomains: getOwnDomains(ctx.config) });
  const attempt = await claimDelivery(ctx, { ...key, kind, campaignId: delivery.campaignId ?? null, recipientGroup, ...windows });
  if (attempt === null) return readClosedDelivery(ctx, key, windows.uncertainClaimMs);

  const idempotencyKey = `${delivery.scope}:${recipientKey}`;
  const fence = { ...key, attempt };
  if (attempt > 1) {
    // An earlier attempt may have reached a provider without idempotency keys: ask it before sending again.
    const sentAfter = new Date(ctx.clock.now().getTime() - windows.uncertainClaimMs);
    const found = await findSentMail(ctx.config, { mail: delivery.mail, idempotencyKey, sentAfter });
    if (found.status === "found") {
      await closeDelivery(ctx, fence, { status: "sent", providerMessageId: found.id, reason: null, providerStatus: null });
      return { status: "sent", id: found.id, ...pickThread(found) };
    }
  }
  const result = await sendMail(ctx, delivery.mail, { idempotencyKey });
  if (result.ok) {
    await closeDelivery(ctx, fence, { status: "sent", providerMessageId: result.value.id, reason: null, providerStatus: null });
    return { status: "sent", id: result.value.id, ...pickThread(result.value) };
  }
  const providerStatus = result.httpStatus ?? null;
  const httpStatus = result.httpStatus === undefined ? {} : { httpStatus: result.httpStatus };
  const retryAfter = result.retryAfterSeconds === undefined ? {} : { retryAfterSeconds: result.retryAfterSeconds };
  if (isHaltingCode(result.error)) {
    await releaseDelivery(ctx, fence, { providerStatus, giveAttemptBack: true });
    return { status: "halted", reason: result.error, ...httpStatus, ...retryAfter };
  }
  if (result.error === "mailing.unavailable" && (maxAttempts === null || attempt < maxAttempts)) {
    await releaseDelivery(ctx, fence, { providerStatus, giveAttemptBack: false });
    return { status: "retry-later", ...httpStatus, ...retryAfter };
  }
  await closeDelivery(ctx, fence, { status: "rejected", providerMessageId: null, reason: result.error, providerStatus });
  return { status: "rejected", reason: result.error, ...httpStatus };
}

function pickThread(sent: { readonly threadId?: string; readonly messageId?: string }): { threadId?: string; messageId?: string } {
  return { ...(sent.threadId === undefined ? {} : { threadId: sent.threadId }), ...(sent.messageId === undefined ? {} : { messageId: sent.messageId }) };
}

/** What `deliverOnce` would do with a delivery now, read without writing or sending. */
export type DeliveryForecast =
  | { readonly status: "send" }
  | { readonly status: "rejected"; readonly reason: "mailing.invalid_input" | "mailing.suppressed" }
  | { readonly status: "done" }
  | { readonly status: "in-flight" }
  | { readonly status: "uncertain" };

/**
 * Reads the ledger, checks the mail and, for list mail, the suppression list, as `deliverOnce` would, and writes
 * and sends nothing. A provider's answer cannot be foreseen: `send` means the mail would reach it. Throws like
 * `deliverOnce` for a malformed scope or kind, and on a database failure.
 */
export async function forecastDelivery(ctx: DeliveryContext, delivery: Delivery, options: DeliverOptions = {}): Promise<DeliveryForecast> {
  const windows = resolveClaimWindows(ctx, options);
  const kind = delivery.mail.kind ?? TRANSACTIONAL_KIND;
  assertDelivery(delivery, kind);
  const key = { scope: delivery.scope, recipientKey: getRecipientKey(delivery.mail.to) };
  const rows = await ctx.db.select({ status: deliveries.status, claimedAt: deliveries.claimedAt }).from(deliveries).where(matchKey(key)).limit(1);
  const row = rows[0];
  if (row?.status === "sent" || row?.status === "rejected") return { status: "done" };
  if (row?.status === "claimed") {
    const age = ctx.clock.now().getTime() - row.claimedAt.getTime();
    if (age <= windows.staleClaimMs) return { status: "in-flight" };
    if (age > windows.uncertainClaimMs && !windows.retakeUncertain) return { status: "uncertain" };
  }
  const validation = validateMail(delivery.mail, {}, getMailingOptions(ctx.config).attachments);
  if (!validation.ok || resolveSender(ctx.config, validation.value) === null) return { status: "rejected", reason: "mailing.invalid_input" };
  if (kind !== TRANSACTIONAL_KIND && (await isSuppressed(ctx, delivery.mail.to))) return { status: "rejected", reason: "mailing.suppressed" };
  return { status: "send" };
}

function isHaltingCode(code: MailingErrorCode): code is HaltingErrorCode {
  return HALTING_ERROR_CODES.has(code);
}

interface ClaimWindows {
  readonly staleClaimMs: number;
  readonly uncertainClaimMs: number;
  readonly retakeUncertain: boolean;
}

/** The claim windows: the call's options, else the module's, else the defaults. */
function resolveClaimWindows(ctx: DeliveryContext, options: DeliverOptions): ClaimWindows {
  const configured = getMailingOptions(ctx.config);
  const staleClaimMs = options.staleClaimMs ?? configured.staleClaimMs;
  const uncertainClaimMs = options.uncertainClaimMs ?? configured.uncertainClaimMs;
  if (uncertainClaimMs <= staleClaimMs) {
    throw new Error(`@softure-ai/mailing: uncertainClaimMs (${String(uncertainClaimMs)}) must be more than staleClaimMs (${String(staleClaimMs)})`);
  }
  return { staleClaimMs, uncertainClaimMs, retakeUncertain: options.retakeUncertain ?? false };
}

/** Lowercase letters, digits and `._:-`, at most 128 characters. */
export function isDeliveryScope(scope: string): boolean {
  return scope.length <= MAX_SCOPE_LENGTH && SCOPE.test(scope);
}

function assertDelivery(delivery: Delivery, kind: string): void {
  if (!isDeliveryScope(delivery.scope)) {
    throw new Error(`@softure-ai/mailing: deliverOnce scope "${delivery.scope}" must be lowercase letters, digits and ._:- (at most 128 characters)`);
  }
  if (!isMailKind(kind)) {
    throw new Error(`@softure-ai/mailing: deliverOnce kind "${kind}" must be kebab-case (at most 64 characters)`);
  }
  if (delivery.campaignId !== undefined && delivery.scope !== `campaign:${delivery.campaignId}`) {
    throw new Error(`@softure-ai/mailing: a delivery of campaign "${delivery.campaignId}" must use the scope "campaign:${delivery.campaignId}"`);
  }
}

interface DeliveryKey {
  readonly scope: string;
  readonly recipientKey: string;
}

/**
 * Takes the row in one statement: a new row, a `pending` one, or a claim older than
 * `staleClaimMs` (and, unless `retakeUncertain`, not older than `uncertainClaimMs`). Resolves with
 * the attempt number that fences the outcome, or `null` when the row is closed, claimed by someone
 * else, or uncertain.
 */
async function claimDelivery(ctx: DeliveryContext, claim: DeliveryKey & ClaimWindows & { readonly kind: string; readonly campaignId: string | null; readonly recipientGroup: string }): Promise<number | null> {
  const now = ctx.clock.now();
  const staleBefore = new Date(now.getTime() - claim.staleClaimMs);
  const uncertainBefore = new Date(now.getTime() - claim.uncertainClaimMs);
  const isStale: SQL | undefined = claim.retakeUncertain
    ? lt(deliveries.claimedAt, staleBefore)
    : and(lt(deliveries.claimedAt, staleBefore), gte(deliveries.claimedAt, uncertainBefore));
  const rows = await ctx.db
    .insert(deliveries)
    .values({ scope: claim.scope, recipientKey: claim.recipientKey, kind: claim.kind, campaignId: claim.campaignId, recipientGroup: claim.recipientGroup, status: "claimed", attempts: 1, claimedAt: now, createdAt: now })
    .onConflictDoUpdate({
      target: [deliveries.scope, deliveries.recipientKey],
      set: { status: "claimed", attempts: sql`${deliveries.attempts} + 1`, claimedAt: now },
      setWhere: or(eq(deliveries.status, "pending"), and(eq(deliveries.status, "claimed"), isStale)),
    })
    .returning();
  return rows[0]?.attempts ?? null;
}

async function readClosedDelivery(ctx: DeliveryContext, key: DeliveryKey, uncertainClaimMs: number): Promise<DeliveryOutcome> {
  const rows = await ctx.db.select({ status: deliveries.status, claimedAt: deliveries.claimedAt }).from(deliveries).where(matchKey(key)).limit(1);
  const row = rows[0];
  if (row?.status === "sent" || row?.status === "rejected") return { status: "done", outcome: row.status };
  if (row?.status === "claimed" && row.claimedAt.getTime() < ctx.clock.now().getTime() - uncertainClaimMs) return { status: "uncertain" };
  // A fresh claim; `pending` only between another sender's release and this read.
  return { status: "in-flight" };
}

type Fence = DeliveryKey & { readonly attempt: number };

/** Writes the outcome if this sender still holds the claim; a stale holder writes nothing. */
async function closeDelivery(
  ctx: DeliveryContext,
  fence: Fence,
  outcome: { readonly status: "sent" | "rejected"; readonly providerMessageId: string | null; readonly reason: string | null; readonly providerStatus: number | null },
): Promise<void> {
  await ctx.db
    .update(deliveries)
    .set({ ...outcome, finishedAt: ctx.clock.now() })
    .where(and(matchKey(fence), eq(deliveries.status, "claimed"), eq(deliveries.attempts, fence.attempt)));
}

/**
 * Puts the claim back for a later run. A halt gives its attempt back: the account's failure says
 * nothing about this mail, so it must not bring the delivery closer to `maxAttempts`.
 */
async function releaseDelivery(ctx: DeliveryContext, fence: Fence, release: { readonly providerStatus: number | null; readonly giveAttemptBack: boolean }): Promise<void> {
  await ctx.db
    .update(deliveries)
    .set({ status: "pending", providerStatus: release.providerStatus, ...(release.giveAttemptBack ? { attempts: fence.attempt - 1 } : {}) })
    .where(and(matchKey(fence), eq(deliveries.status, "claimed"), eq(deliveries.attempts, fence.attempt)));
}

function matchKey(key: DeliveryKey) {
  return and(eq(deliveries.scope, key.scope), eq(deliveries.recipientKey, key.recipientKey));
}
