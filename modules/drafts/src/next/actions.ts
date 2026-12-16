"use server";

// The draft view's server actions. The role is checked first, through the app's panel guard, before the form is read
// (never from a bound argument, which the client controls, docs/02 §8); the actor id for the version history comes
// from that check too. Unexpected failures become `safeError` codes. A stored change revalidates the inbox and its
// draft pages, so the view re-renders with the new version or decision.
import { err, errorLogLabel, getLocalDateTimeInstant, isLocalDateTime, ok, safeError, type ErrorCode, type Result } from "@softure-ai/core";
import { getSoftureConfig } from "@softure-ai/core/next";
import type { ActionResult } from "@softure-ai/ui";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { approveDraft, editDraft, rejectDraft, requestRevision } from "../server/drafts.js";
import { getDraftsOptions, getDraftsRoutes, type DraftsContext } from "../server/options.js";
import { getDraftsContext } from "./context.js";

const baseInput = z.object({
  draftId: z.string().catch(""),
  expectedVersion: z.coerce.number().int().min(1).optional().catch(undefined),
});

/** Saves the reviewer's own title and body as a new version. */
export async function editDraftAction(formData: FormData): Promise<ActionResult> {
  return run("edit", formData, async (ctx, actorId, base) => {
    const input = z.object({ title: z.string().catch(""), body: z.string().catch("") }).parse({ title: formData.get("title"), body: formData.get("body") });
    return editDraft(ctx, base.draftId, { title: input.title, body: input.body, actorId, ...version(base) });
  });
}

/** Asks the AI for a new version from the reviewer's feedback. */
export async function reviseDraftAction(formData: FormData): Promise<ActionResult> {
  return run("revise", formData, async (ctx, actorId, base) => {
    const feedback = z.string().catch("").parse(formData.get("feedback"));
    return requestRevision(ctx, base.draftId, { feedback, actorId, ...version(base) });
  });
}

/** Approves the draft, to send at once or at the local time in `sendAt` (`YYYY-MM-DDTHH:mm`, the app's time zone). */
export async function approveDraftAction(formData: FormData): Promise<ActionResult> {
  return run("approve", formData, async (ctx, actorId, base) => {
    const raw = z.string().catch("").parse(formData.get("sendAt")).trim();
    if (raw !== "" && !isLocalDateTime(raw)) return err("drafts.invalid_input");
    const sendAt = raw === "" ? {} : { sendAt: getLocalDateTimeInstant(raw, ctx.config.timezone) };
    return approveDraft(ctx, base.draftId, { actorId, ...sendAt, ...version(base) });
  });
}

/** Rejects the draft. */
export async function rejectDraftAction(formData: FormData): Promise<ActionResult> {
  return run("reject", formData, (ctx, actorId, base) => rejectDraft(ctx, base.draftId, { actorId, ...version(base) }));
}

type BaseInput = z.output<typeof baseInput>;

function version(base: BaseInput): { readonly expectedVersion?: number } {
  return base.expectedVersion === undefined ? {} : { expectedVersion: base.expectedVersion };
}

async function run(
  name: string,
  formData: FormData,
  act: (ctx: DraftsContext, actorId: string, base: BaseInput) => Promise<Result<unknown, ErrorCode>>,
): Promise<ActionResult> {
  const config = getSoftureConfig();
  const options = getDraftsOptions(config);
  if (options.panelGuard === undefined) return err("drafts.forbidden");
  const actor = await options.panelGuard.authorizeRole(options.panelRole);
  if (!actor.ok) return err(actor.error);
  // Every field has a `catch`, so parsing cannot fail.
  const base = baseInput.parse({ draftId: formData.get("draftId"), expectedVersion: formData.get("expectedVersion") ?? undefined });
  let result: Result<unknown, ErrorCode>;
  try {
    result = await act(await getDraftsContext(config), actor.value.id, base);
  } catch (error) {
    console.error(`@softure-ai/drafts: the ${name} action failed: ${errorLogLabel(error)}`);
    return safeError(error);
  }
  if (!result.ok) return err(result.error);
  // Outside the try: the change is stored, so a revalidation failure must not report it as failed.
  revalidatePath(getDraftsRoutes(config).inbox, "layout");
  return ok();
}
