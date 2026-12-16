"use server";

// The admin page's server actions. Each reads the admin from the session (never from a bound argument, which the
// client controls, docs/02 §8) before it reads the form, records the admin as the decision's actor, and revalidates
// the page. Unexpected failures become `safeError` codes.
import { authorizeRole } from "@softure-ai/auth/next";
import { errorLogLabel, safeError, type CoreErrorCode } from "@softure-ai/core";
import { getSoftureConfig } from "@softure-ai/core/next";
import { revalidatePath } from "next/cache";
import type { AdminActionState, EntityResolutionErrorCode } from "../contract.js";
import { LOG_FIELD, REVIEW_FIELD } from "../fields.js";
import { acceptReview, rejectReview, undoMerge } from "../server/decisions.js";
import { getEntityResolutionOptions, type EntityResolutionContext } from "../server/store.js";
import { getAdminRoute, getEntityResolutionContext } from "./context.js";

const MAX_ID_LENGTH = 64;

function readId(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.slice(0, MAX_ID_LENGTH) : "";
}

function reportFailure(operation: string, error: unknown): CoreErrorCode {
  console.error(`@softure-ai/entity-resolution: ${operation} failed: ${errorLogLabel(error)}`);
  return safeError(error).error;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Decide = (ctx: EntityResolutionContext, id: string, input: { readonly actor: string }) => Promise<{ readonly ok: true } | { readonly ok: false; readonly error: EntityResolutionErrorCode }>;

async function runAdminAction(field: string, operation: string, decide: Decide, formData: FormData): Promise<AdminActionState> {
  const config = getSoftureConfig();
  const admin = await authorizeRole(getEntityResolutionOptions(config).adminRole);
  if (!admin.ok) return { status: "error", error: admin.error };
  const id = readId(formData, field);
  if (!UUID_PATTERN.test(id)) return { status: "error", error: "entity-resolution.not_found" };
  try {
    const result = await decide(await getEntityResolutionContext(config), id, { actor: admin.value.id });
    if (!result.ok) return { status: "error", error: result.error };
  } catch (error) {
    return { status: "error", error: reportFailure(operation, error) };
  }
  revalidatePath(getAdminRoute(config));
  return { status: "done" };
}

/** Merges the review item's pair. Only for the role of `entityResolution({ adminRole })`, read from the session. */
export async function acceptReviewAction(_previous: AdminActionState, formData: FormData): Promise<AdminActionState> {
  return runAdminAction(REVIEW_FIELD, "accepting a review", acceptReview, formData);
}

/** Remembers the review item's pair as different. Only for the admin role, read from the session. */
export async function rejectReviewAction(_previous: AdminActionState, formData: FormData): Promise<AdminActionState> {
  return runAdminAction(REVIEW_FIELD, "rejecting a review", rejectReview, formData);
}

/** Undoes a merge or an attach from the ledger. Only for the admin role, read from the session. */
export async function undoMergeAction(_previous: AdminActionState, formData: FormData): Promise<AdminActionState> {
  return runAdminAction(LOG_FIELD, "undoing a merge", undoMerge, formData);
}
