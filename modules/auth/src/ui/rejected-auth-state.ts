import { type ActionRejection, getSubmittedText } from "@softure-ai/ui";
import type { AuthFormState } from "../contract.js";

/** An auth form's state after its action rejected: the generic error, with the typed email kept (never a password). */
export function getRejectedAuthState({ payload }: ActionRejection<AuthFormState, FormData>): AuthFormState {
  const email = getSubmittedText(payload, "email");
  return { status: "error", error: "core.unexpected", ...(email === undefined ? {} : { email }) };
}
