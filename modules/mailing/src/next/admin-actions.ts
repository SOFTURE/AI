"use server";

// The admin page's server action. The role is checked first, through the app's `panelGuard`, before the form is read
// (never from a bound argument, which the client controls, docs/02 §8); without a guard it is refused. Unexpected
// failures become `safeError` codes, logged by kind only. A change revalidates the page route.
import { errorLogLabel, safeError } from "@softure-ai/core";
import { getSoftureConfig } from "@softure-ai/core/next";
import { revalidatePath } from "next/cache";
import type { MailingPanelFormState } from "../contract.js";
import { getMailingOptions, getMailingRoutes } from "../server/options.js";
import { cancelOutreach } from "../server/outreach.js";
import { getMailingContext } from "./context.js";

/** Longer than an id, so a cut value can never match a real one. */
const MAX_ID_LENGTH = 64;

const FORBIDDEN: MailingPanelFormState = { status: "error", error: "auth.forbidden" };

/** Cancels the queued one-to-one message of the form's `id`; one that is no longer queued is refused. */
export async function cancelOutreachAction(_previous: MailingPanelFormState, formData: FormData): Promise<MailingPanelFormState> {
  const config = getSoftureConfig();
  const options = getMailingOptions(config);
  if (options.panelGuard === undefined) return FORBIDDEN;
  if (!(await options.panelGuard.authorizeRole(options.panelRole)).ok) return FORBIDDEN;
  const value = formData.get("id");
  const id = typeof value === "string" ? value.slice(0, MAX_ID_LENGTH) : "";
  let cancelled: boolean;
  try {
    cancelled = await cancelOutreach(await getMailingContext(config), id);
  } catch (error) {
    console.error(`@softure-ai/mailing: cancelling a one-to-one message failed: ${errorLogLabel(error)}`);
    return { status: "error", error: safeError(error).error };
  }
  if (!cancelled) return { status: "error", error: "mailing.not_cancellable" };
  // Outside the try: the change is stored, so a revalidation failure must not report it as failed.
  revalidatePath(getMailingRoutes(config).panel);
  return { status: "ok" };
}
