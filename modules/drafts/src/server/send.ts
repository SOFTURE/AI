// The send of an approved draft: the app's `onApproved` runs outside any transaction (it talks to the outside
// world), and its answer is recorded only while the draft is still approved, so a repeated job never sends twice
// and never overwrites a recorded outcome.
import { errorLogLabel, type ErrorCode } from "@softure-ai/core";
import { and, eq } from "drizzle-orm";
import { MAX_ERROR_CODE_LENGTH, MAX_EXTERNAL_ID_LENGTH } from "../contract.js";
import { drafts } from "../schema.js";
import { getDraftsOptions, type DraftsContext } from "./options.js";
import { findDraftRow, toDraft } from "./records.js";

/** The code a draft fails with when the send hook threw on its last attempt. */
export const SEND_THREW_CODE = "drafts.send_failed" satisfies ErrorCode;

/**
 * What one send attempt did: `sent` or `failed` recorded, `retry` (a retryable failure or a throw before the last
 * attempt, recorded nowhere), or `skipped` (the draft is gone or no longer approved).
 */
export type SendOutcome =
  | { readonly kind: "sent" }
  | { readonly kind: "failed"; readonly code: ErrorCode }
  | { readonly kind: "retry"; readonly code: ErrorCode }
  | { readonly kind: "skipped" };

/** Sends an approved draft through the app's hook; `isLastAttempt` turns a retryable failure into `failed`. */
export async function sendApprovedDraft(ctx: DraftsContext, draftId: string, options: { readonly isLastAttempt: boolean }): Promise<SendOutcome> {
  const row = await findDraftRow(ctx.db, draftId);
  if (row?.status !== "approved") return { kind: "skipped" };
  const { onApproved } = getDraftsOptions(ctx.config);
  let result: Awaited<ReturnType<typeof onApproved>>;
  try {
    result = await onApproved(toDraft(row), ctx);
  } catch (error) {
    console.error(`@softure-ai/drafts: the send hook threw for a ${row.kind} draft: ${errorLogLabel(error)}`);
    if (!options.isLastAttempt) return { kind: "retry", code: SEND_THREW_CODE };
    return recordFailure(ctx, row.id, SEND_THREW_CODE);
  }
  if (!result.ok) {
    // A code too long for the column is a bug in the hook; the draft still fails, under the module's own code.
    const code = result.error.length <= MAX_ERROR_CODE_LENGTH ? result.error : SEND_THREW_CODE;
    if (result.retryable === true && !options.isLastAttempt) return { kind: "retry", code };
    return recordFailure(ctx, row.id, code);
  }
  const now = ctx.clock.now();
  const externalId = result.value?.externalId?.slice(0, MAX_EXTERNAL_ID_LENGTH);
  const updated = await ctx.db
    .update(drafts)
    .set({ status: "sent", sentAt: now, externalId: externalId === undefined || externalId === "" ? null : externalId, remindAt: null, updatedAt: now })
    .where(and(eq(drafts.id, row.id), eq(drafts.status, "approved")))
    .returning({ id: drafts.id });
  return updated.length > 0 ? { kind: "sent" } : { kind: "skipped" };
}

async function recordFailure(ctx: DraftsContext, draftId: string, code: ErrorCode): Promise<SendOutcome> {
  const now = ctx.clock.now();
  const updated = await ctx.db
    .update(drafts)
    .set({ status: "failed", errorCode: code, updatedAt: now })
    .where(and(eq(drafts.id, draftId), eq(drafts.status, "approved")))
    .returning({ id: drafts.id });
  return updated.length > 0 ? { kind: "failed", code } : { kind: "skipped" };
}
