import { type ActionRejection, getSubmittedText } from "@softure-ai/ui";
import type { WaitlistFormState } from "../contract.js";
import { EMAIL_FIELD, getScopeFieldName } from "../fields.js";

const SCOPE_FIELD_PREFIX = getScopeFieldName("");

/**
 * The join form's state after its action rejected (the network drops, a stale action after a deploy): the generic
 * error, with the typed email and the checked scopes kept.
 */
export function getRejectedWaitlistState({ payload }: ActionRejection<WaitlistFormState, FormData>): WaitlistFormState {
  const email = getSubmittedText(payload, EMAIL_FIELD);
  const scopes = [...payload.keys()].filter((name) => name.startsWith(SCOPE_FIELD_PREFIX)).map((name) => name.slice(SCOPE_FIELD_PREFIX.length));
  return { status: "error", error: "core.unexpected", scopes, ...(email === undefined ? {} : { email }) };
}
