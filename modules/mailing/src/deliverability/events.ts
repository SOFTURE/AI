// The deliverability events an app reports about mail it sent: a bounce (from a DSN, the provider's webhook or a
// reply classifier), a reply, a spam complaint (a feedback loop). Each counts once per kind, delivery scope and
// recipient, so a second report of the same bounce changes nothing. A hard bounce (source `bounce`) and a complaint
// (source `operator`) also suppress the recipient: mailing them again hurts the sender's reputation.
import type { Queryable } from "@softure-ai/db";
import type { ModuleContext } from "@softure-ai/core";
import { getRecipientGroup } from "../recipient-groups.js";
import { deliverabilityEvents, type DeliverabilityEventKind } from "../schema.js";
import { isDeliveryScope } from "../server/deliveries.js";
import { getMailingOptions, getOwnDomains } from "../server/options.js";
import { suppressRecipient } from "../server/suppressions.js";
import { getRecipientKey } from "../server/unsubscribe-link.js";

export type DeliverabilityEventContext = ModuleContext<Queryable>;

export interface DeliverabilityEventInput {
  /** The recipient's address; stored as its key and provider group only. */
  readonly to: string;
  /** The delivery scope the event is about (`deliverOnce`'s scope, e.g. `outreach:lead_42:1`). */
  readonly scope: string;
  /** When it happened; default now. */
  readonly at?: Date;
}

export interface BounceInput extends DeliverabilityEventInput {
  /** `hard`: the mailbox does not exist (5.x.x); `soft`: a full mailbox or a transient failure (4.x.x). */
  readonly type: "hard" | "soft";
  /** Suppress the recipient after a hard bounce; default true. */
  readonly suppress?: boolean;
}

export interface ComplaintInput extends DeliverabilityEventInput {
  /** Suppress the recipient; default true. */
  readonly suppress?: boolean;
}

/** Records a bounce; resolves whether it was new. Throws for a malformed scope and on a database failure. */
export async function recordBounce(ctx: DeliverabilityEventContext, input: BounceInput): Promise<boolean> {
  const recorded = await recordEvent(ctx, "bounce", input, input.type);
  if (input.type === "hard" && input.suppress !== false) await suppressRecipient(ctx, input.to, "bounce");
  return recorded;
}

/** Records a reply; resolves whether it was new. Throws for a malformed scope and on a database failure. */
export async function recordReply(ctx: DeliverabilityEventContext, input: DeliverabilityEventInput): Promise<boolean> {
  return recordEvent(ctx, "reply", input, null);
}

/** Records a spam complaint; resolves whether it was new. Throws for a malformed scope and on a database failure. */
export async function recordComplaint(ctx: DeliverabilityEventContext, input: ComplaintInput): Promise<boolean> {
  const recorded = await recordEvent(ctx, "complaint", input, null);
  if (input.suppress !== false) await suppressRecipient(ctx, input.to);
  return recorded;
}

async function recordEvent(ctx: DeliverabilityEventContext, kind: DeliverabilityEventKind, input: DeliverabilityEventInput, bounceType: "hard" | "soft" | null): Promise<boolean> {
  if (!isDeliveryScope(input.scope)) {
    throw new Error(`@softure-ai/mailing: a ${kind} event's scope "${input.scope}" must be lowercase letters, digits and ._:- (at most 128 characters)`);
  }
  const now = ctx.clock.now();
  const recipientGroup = getRecipientGroup(input.to, { groups: getMailingOptions(ctx.config).recipientGroups, ownDomains: getOwnDomains(ctx.config) });
  const rows = await ctx.db
    .insert(deliverabilityEvents)
    .values({ kind, scope: input.scope, recipientKey: getRecipientKey(input.to), recipientGroup, bounceType, occurredAt: input.at ?? now, createdAt: now })
    .onConflictDoNothing()
    .returning({ kind: deliverabilityEvents.kind });
  return rows.length > 0;
}
